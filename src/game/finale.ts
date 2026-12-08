// @ts-nocheck -- TSL uniform typing; game logic is checked in game.ts
// Pelican story, chapters 4-5 (design doc "Chapters by animal").
// Ch4 "The boss": hire pilots; Gristle's gulls sabotage the routes; shoo them,
// then win Gristle over or chase him out of the harbour.
// Ch5 "The takeover": Bartleby's plan. Pull up Greyline's survey stakes, airlift
// the regulars to the unveiling on the main pier, steal the plans and drop them
// in the harbour. The pelican's own ending; free play continues after.
import { Scene, Vector3, MathUtils, Group, Mesh, BoxGeometry, CylinderGeometry, PlaneGeometry, ConeGeometry, MeshStandardNodeMaterial, CanvasTexture, SRGBColorSpace, DoubleSide, CatmullRomCurve3 } from 'three/webgpu';
import { texture, vec3, sin, time, positionLocal } from 'three/tsl';
import type { Flight } from './flight';
import type { PelicanJourney } from './save';
import { Gull } from '../animals/gull';
import { Beacon } from './beacon';
import { makeCritter, type Critter } from './critters';

export interface FinaleUI {
  say(text: string, at: Vector3, who?: string): void;
  goal(text: string): void;
  toast(text: string): void;
  banner(title: string, sub: string): void;
  sound(name: string): void;
  reward(coins: number, trust: number): void;
  choose(title: string, body: string, options: Array<{ label: string; disabled?: boolean }>): Promise<number>;
  spawnStoryFlight(def: any, from: string, to: string): void;
  hasJob(id: string): boolean;
  setHour(h: number): void;
  hireGristle(): void;
  carryPlans(on: boolean): void;
  ending(): void;
  /** Where the market notice board is (crew hiring). */
  market: Vector3;
  save(): void;
}

const GRISTLE = 'Captain Gristle';
const BART = 'Uncle Bartleby';
const SHOOS = 4;
const SAB_SPOTS = ['old pier', 'fish market', 'boat 1', 'boat 2', 'fountain', 'cafe roof', 'bakery roof', 'roof 7', 'roof 21', 'piling 2'];
const STAKES = ['roof 7', 'fountain', 'north roof', 'boat 2', 'fish market'];
const DROP = new Vector3(-28, 0, 52);
const NICE: Record<string, string> = { 'old pier': 'your old pier', 'fish market': 'the fish market', 'boat 1': 'the blue boat', 'boat 2': 'the red boat', fountain: 'the fountain', 'cafe roof': 'the café roof', 'bakery roof': 'the bakery roof', 'roof 7': 'a harbour roof', 'roof 21': 'a harbour roof', 'piling 2': 'a piling by the pier' };
const free = (o: any) => o?.traverse?.((m: any) => { if (m.isMesh) { m.geometry?.dispose(); for (const x of Array.isArray(m.material) ? m.material : [m.material]) { x?.colorNode?.value?.dispose?.(); x?.dispose?.(); } } }); // deep water past the moored boats

const line = (who: string, ask: string[], pick: string[], thanks: string[]) => ({
  name: who, kind: 'mouse', regular: true, story: true, likesThrills: true, tipMul: 0, unlock: 1,
  lines: { ask, pick, scared: [], thrill: [], bump: ['Steady! This is a secret mission!'], thanks, refuse: ['Not yet!'] },
});
/** The regulars, flown to the unveiling to cause a polite commotion. */
const AIRLIFT = [
  { ...line('Pip', ['Is it time? It is time!'], ['I will run up the mayor\'s trouser leg. For the harbour!'], ['Squeak! In position.']), id: 'air-pip', kind: 'mouse', from: 'old pier' },
  { ...line('Mrs. Pennywhistle', ['I have my best hat on, dear.'], ['I shall roll into a ball in the ribbon. Nobody cuts a ribbon past a hedgehog.'], ['Splendid. Now, where is that ribbon?']), id: 'air-penny', kind: 'hedgehog', from: 'fish market', likesThrills: false },
  { ...line('Doris', ['Ribbit. Let\'s get wet.'], ['I\'m bringing forty cousins. They\'re very loud.'], ['RIBBIT. (Forty cousins answer from under the pier.)']), id: 'air-doris', kind: 'frog', from: 'boat 2' },
  { ...line('Clementine', ['I brought acorns. For throwing.'], ['Double espresso. Triple. Let\'s GO.'], ['Acorns ready. Humans beware.']), id: 'air-clem', kind: 'squirrel', from: 'cafe' },
];

function signTex(lines: string[], bg: string, ink: string, w = 512, h = 256) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const k = c.getContext('2d')!;
  k.fillStyle = bg; k.fillRect(0, 0, w, h);
  k.fillStyle = ink; k.textAlign = 'center'; k.textBaseline = 'middle';
  lines.forEach((l, i) => { k.font = `${i === 0 ? 'bold 46' : '30'}px Helvetica, Arial, sans-serif`; k.fillText(l, w / 2, h * (0.3 + i * 0.25)); });
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
  return t;
}

export class Finale {
  private gristle = new Gull(1.5);
  private gPos = new Vector3();
  private gYaw = 0;
  private gMode: 'hidden' | 'perched' | 'fleeing' | 'arriving' | 'gone' = 'hidden';
  private gT = 0;
  private gFrom = new Vector3();
  private gTo = new Vector3();
  private chase: CatmullRomCurve3 | null = null;
  private chaseS = 0;
  private chaseHeld = 0;
  private chaseLost = 0;
  private chasing = false;
  private sabs: Array<{ g: Gull; place: string; pos: Vector3; leave: number; from: Vector3 }> = [];
  private sabCD = 3;
  private stakes: Array<{ id: string; g: Group; beacon: Beacon }> = [];
  private tent: Group | null = null;
  private bart: Critter | null = null;
  private plansBeacon = new Beacon(12, 0.9);
  private dropBeacon = new Beacon(24, 1.4);
  private timers: number[] = [];
  private lock = 0;
  private t = 0;
  private respawnAt = 0;
  private busy = false;
  private ch4At = -1;
  get isChasing() { return this.chasing; }
  get talking() { return this.lock >= 50; }

  constructor(private scene: Scene, private j: PelicanJourney, private ui: FinaleUI, private places: Record<string, Vector3>, private home: Vector3) {
    scene.add(this.gristle.root);
    this.gristle.root.visible = false;
    this.plansBeacon.setColor(0xffd060); this.plansBeacon.setAlpha(0); scene.add(this.plansBeacon.group);
    this.dropBeacon.setColor(0x7ec8ff); this.dropBeacon.setAlpha(0); this.dropBeacon.group.position.copy(DROP); scene.add(this.dropBeacon.group);
    this.sync();
  }

  private get c4() { return this.j.story.c4 ?? 0; }
  private set c4(v) { this.j.story.c4 = v; }
  private get c5() { return this.j.story.c5 ?? 0; }
  private set c5(v) { this.j.story.c5 = v; }
  private later(ms: number, fn: () => void) { this.timers.push(window.setTimeout(fn, ms)); }

  /** Put the world in the state the save describes (on load and after each step). */
  private sync() {
    const j = this.j;
    // Gristle: waiting at the pier during the showdown, otherwise away
    if (j.chapter === 4 && this.c4 === 2 && this.gMode !== 'fleeing') {
      this.gPos.copy(this.places['main pier end']).add(new Vector3(-1.3, 0, -1.6));
      this.gYaw = Math.PI; this.gMode = 'perched'; this.gristle.root.visible = true;
    } else if (j.story.gristle === 1 && j.chapter >= 5 && this.gMode !== 'arriving') {
      // hired: he holds court at the main pier end in his new cap
      this.gPos.copy(this.places['main pier end']).add(new Vector3(-1.5, 0, -0.5));
      this.gYaw = Math.PI * 0.5; this.gMode = 'perched'; this.gristle.root.visible = true;
    } else if (!this.chasing && this.gMode !== 'arriving') { this.gMode = 'hidden'; this.gristle.root.visible = false; }
    // stakes
    if (j.chapter === 5 && this.c5 === 1 && !this.stakes.length) this.placeStakes();
    if (!(j.chapter === 5 && this.c5 === 1)) this.clearStakes();
    // the Greyline tent from chapter 5's airlift on
    if (j.chapter === 5 && this.c5 >= 2 && !this.tent) this.buildTent();
    if (this.tent) this.tent.visible = j.chapter === 5 && this.c5 >= 2;
    if (this.plans) this.plans.visible = this.c5 < 4;
    this.ui.carryPlans(j.chapter === 5 && this.c5 === 4);
    // Bartleby waits at the village at the start of chapter 5
    if (j.chapter === 5 && this.c5 === 0 && !this.bart) {
      this.bart = makeCritter('mouse');
      this.bart.group.scale.setScalar(1.4);
      this.bart.group.position.copy(this.home).add(new Vector3(-0.9, 0, -1.4));
      this.scene.add(this.bart.group);
    }
    if (this.bart && !(j.chapter === 5 && this.c5 === 0)) { this.scene.remove(this.bart.group); this.bart = null; }
    if (!(j.chapter === 4 && this.c4 === 1)) this.clearSabs();
  }

  dispose() {
    this.timers.forEach(clearTimeout); this.timers = [];
    this.clearSabs(); this.clearStakes();
    if (this.bart) { this.scene.remove(this.bart.group); free(this.bart.group); }
    if (this.tent) { this.scene.remove(this.tent); free(this.tent); }
    this.scene.remove(this.gristle.root, this.plansBeacon.group, this.dropBeacon.group);
    free(this.gristle.root);
    this.ui.carryPlans(false);
  }

  /** Crew earn less while Gristle's gulls are bothering the routes. */
  sabotageMul() { return this.sabs.length ? 0.7 : 1; }

  // ------------------------------------------------------------------ chapter flow
  private check() {
    const j = this.j;
    if (j.chapter === 4 && this.ch4At < 0) this.ch4At = this.t;
    if (j.chapter === 4 && this.c4 === 0 && (j.crew?.length ?? 0) >= 2 && !this.busy && this.t - this.ch4At > 9) {
      this.busy = true;
      this.c4 = 1;
      this.sabCD = 6;
      this.later(1500, () => { this.ui.banner('Gull Express strikes back', 'Gristle is sabotaging your routes'); this.ui.sound('refuse'); this.busy = false; });
      this.later(6000, () => this.ui.toast('Gulls are squatting on your pickup spots. Land next to one to shoo it'));
      this.ui.save();
    }
    if (j.chapter === 4 && this.c4 === 1 && (j.story.shoo ?? 0) >= SHOOS && !this.busy) {
      this.c4 = 2;
      this.clearSabs();
      this.sync();
      this.ui.banner('Gristle wants a word', 'Main pier end');
      this.ui.sound('levelup');
      this.ui.save();
    }
    if (j.chapter === 5) {
      // story passengers must always be somewhere
      if (this.c5 === 2 && j.upgrades.nest >= 4 && this.t > this.respawnAt) {
        this.respawnAt = this.t + 5;
        const done = j.story.air ?? 0;
        AIRLIFT.forEach((a, i) => { if (!(done & (1 << i)) && !this.ui.hasJob(a.id)) this.ui.spawnStoryFlight(a, a.from, 'main pier end'); });
      }
    }
  }

  onDelivered(info: { id: string }) {
    const i = AIRLIFT.findIndex((a) => a.id === info.id);
    if (i < 0 || this.j.chapter !== 5) return;
    const st = this.j.story;
    st.air = (st.air ?? 0) | (1 << i);
    const n = [0, 1, 2, 3].filter((k) => st.air & (1 << k)).length;
    this.ui.toast(`${AIRLIFT[i].name} is in position (${n}/4)`);
    if (n >= 4) {
      this.c5 = 3;
      this.sync();
      this.ui.setHour(20.6);
      this.later(1200, () => { this.ui.banner('The unveiling', 'Night falls on the main pier'); this.ui.sound('levelup'); });
      this.later(5200, () => this.ui.toast('The plans are on the easel in the Greyline tent. Grab them!'));
    }
  }

  // ------------------------------------------------------------------ per frame
  update(dt: number, f: Flight, action: boolean, carrying: boolean): string | null {
    this.t += dt;
    this.lastBird.copy(f.pos);
    this.lock = Math.max(0, this.lock - dt);
    this.check();
    this.updateGristle(dt, f);
    this.updateSabs(dt, f);
    this.plansBeacon.setAlpha(this.j.chapter === 5 && this.c5 === 3 ? 1 : 0);
    this.dropBeacon.setAlpha(this.j.chapter === 5 && this.c5 === 4 ? MathUtils.clamp(f.pos.distanceTo(DROP) / 15 - 0.2, 0, 1) : 0);
    for (const s of this.stakes) s.beacon.setAlpha(MathUtils.clamp(f.pos.distanceTo(s.g.position) / 10 - 0.3, 0, 1));
    if (this.bart) this.bart.anim(this.t, f.pos.distanceTo(this.bart.group.position) < 8 ? 1 : 0);
    if (this.lock >= 50) return 'Listening...';
    if (this.lock || carrying) return null;
    const perched = f.mode === 'perched';
    const near = (p: Vector3, r: number) => Math.hypot(f.pos.x - p.x, f.pos.z - p.z) < r && Math.abs(f.pos.y - p.y) < 2.6;
    const j = this.j;
    if (j.chapter === 4 && this.c4 === 1 && perched) {
      const s = this.sabs.find((x) => !x.leave && x.g.root.position.distanceTo(x.pos) < 0.5 && near(x.g.root.position, 6));
      if (s) { if (action) this.shoo(s); return 'Shoo the gull'; }
    }
    if (j.chapter === 4 && this.c4 === 2 && perched && this.gMode === 'perched' && near(this.gPos, 6.5)) {
      if (action) this.showdown();
      return 'Talk to Gristle';
    }
    if (j.chapter === 5 && this.c5 === 0 && perched && this.bart && near(this.bart.group.position, 6)) {
      if (action) this.bartleby();
      return 'Talk to Uncle Bartleby';
    }
    if (j.chapter === 5 && this.c5 === 1 && perched) {
      const s = this.stakes.find((x) => near(x.g.position, 6));
      if (s) { if (action) this.pullStake(s); return 'Pull up the stake'; }
    }
    if (j.chapter === 5 && this.c5 === 3 && perched && this.tent && near(this.tent.position, 6.5)) {
      if (action) this.grabPlans();
      return 'Grab the plans';
    }
    if (j.chapter === 5 && this.c5 === 4 && f.mode !== 'perched' && Math.hypot(f.pos.x - DROP.x, f.pos.z - DROP.z) < 16) {
      if (action) this.dropPlans(f);
      return 'Drop the plans!';
    }
    return null;
  }

  goal(carrying: boolean): string | null {
    const j = this.j;
    if (this.chasing) return null;
    if (j.chapter === 4 && this.c4 === 0 && !carrying) {
      if (!((j.builds.crewnests ?? 0) >= 1)) return 'Chapter goal: build crew nests at your village (12 twigs, 6 planks)';
      if (!((j.upgrades.crewT ?? 0) >= 1)) return 'Chapter goal: buy the Hiring hall (Upgrades, Crew)';
      if ((j.crew?.length ?? 0) < 2) return `Chapter goal: hire pilots at the market notice board (${j.crew?.length ?? 0}/2)`;
      return null;
    }
    if (j.chapter === 4 && this.c4 === 1) return `Shoo Gristle's gulls off your pickup spots (${Math.min(SHOOS, j.story.shoo ?? 0)}/${SHOOS})`;
    if (j.chapter === 4 && this.c4 === 2 && !carrying) return 'Gristle is waiting at the main pier end';
    if (j.chapter === 5 && this.c5 === 0 && !carrying) return 'Uncle Bartleby is waiting at your village';
    if (j.chapter === 5 && this.c5 === 2 && j.upgrades.nest < 4) return 'Build the Pelican Air terminal (Upgrades, Home): the regulars will gather there first';
    if (j.chapter === 5 && this.c5 === 2) return `Fly your regulars to the main pier end (${[0, 1, 2, 3].filter((k) => (j.story.air ?? 0) & (1 << k)).length}/4)`;
    if (j.chapter === 5 && this.c5 === 1) return `Pull up Greyline's survey stakes (${this.stakeCount()}/${STAKES.length})`;
    if (j.chapter === 5 && this.c5 === 3) return 'Grab the plans from the Greyline tent on the main pier';
    if (j.chapter === 5 && this.c5 === 4) return 'Drop the plans into the deep water past the boats';
    return null;
  }

  private lastBird = new Vector3();
  private nearestOf<T>(list: T[], pos: (x: T) => Vector3) { return list.slice().sort((a, b) => pos(a).distanceToSquared(this.lastBird) - pos(b).distanceToSquared(this.lastBird))[0]; }

  target(carrying: boolean): { pos: Vector3; label: string } | null {
    const j = this.j;
    if (this.chasing) return { pos: this.gPos, label: 'Gristle' };
    if (carrying) return null;
    if (j.chapter === 4 && this.c4 === 1 && this.sabs.length) {
      const s = this.nearestOf(this.sabs.filter((x) => !x.leave), (x) => x.pos);
      return s ? { pos: s.pos, label: 'Gull' } : null;
    }
    if (j.chapter === 4 && this.c4 === 2) return { pos: this.gPos, label: 'Gristle' };
    if (j.chapter === 4 && this.c4 === 0) {
      if (!((j.builds.crewnests ?? 0) >= 1)) return { pos: this.home, label: 'Village' };
      if ((j.upgrades.crewT ?? 0) >= 1 && (j.crew?.length ?? 0) < 2) return { pos: this.ui.market, label: 'Notice board' };
    }
    if (j.chapter === 5 && this.c5 === 0 && this.bart) return { pos: this.bart.group.position, label: 'Bartleby' };
    if (j.chapter === 5 && this.c5 === 1) { const s = this.nearestOf(this.stakes, (x) => x.g.position); return s ? { pos: s.g.position, label: 'Stake' } : null; }
    if (j.chapter === 5 && this.c5 === 3 && this.tent) return { pos: this.tent.position, label: 'Plans' };
    if (j.chapter === 5 && this.c5 === 4) return { pos: DROP, label: 'Deep water' };
    return null;
  }

  wantsQuiet() { return this.chasing || (this.j.chapter === 5 && this.c5 >= 3); }

  objectives(): Array<[string, boolean]> {
    const j = this.j, st = j.story;
    if (j.chapter === 4) return [
      ['Build crew nests at your village', (j.builds.crewnests ?? 0) >= 1],
      ['Open the hiring hall (Upgrades, Crew)', (j.upgrades.crewT ?? 0) >= 1],
      [`Hire two pilots (market notice board) (${Math.min(2, j.crew?.length ?? 0)}/2)`, (j.crew?.length ?? 0) >= 2],
      [`Shoo Gristle's gulls (${Math.min(SHOOS, st.shoo ?? 0)}/${SHOOS})`, (st.shoo ?? 0) >= SHOOS],
      ['Settle things with Gristle', this.c4 >= 3],
    ];
    if (j.chapter === 5) return [
      ['Hear Uncle Bartleby\'s plan', this.c5 >= 1],
      [`Pull up the survey stakes (${this.stakeCount()}/${STAKES.length})`, this.c5 >= 2],
      ['Build the Pelican Air terminal (Upgrades, Home)', j.upgrades.nest >= 4],
      [`Airlift your regulars to the unveiling (${[0, 1, 2, 3].filter((k) => (st.air ?? 0) & (1 << k)).length}/4)`, this.c5 >= 3],
      ['Steal the plans', this.c5 >= 4],
      ['Sink them in the harbour', this.c5 >= 5],
    ];
    return [['Free play: max every upgrade, grow the crew, find every Treasure', false]];
  }

  // ------------------------------------------------------------------ chapter 4: gulls
  private clearSabs() { for (const s of this.sabs) { this.scene.remove(s.g.root); free(s.g.root); } this.sabs = []; }

  private updateSabs(dt: number, f: Flight) {
    if (!(this.j.chapter === 4 && this.c4 === 1)) return;
    this.sabCD -= dt;
    if (this.sabCD <= 0 && this.sabs.filter((s) => !s.leave).length < 2) {
      this.sabCD = 25 + Math.random() * 15;
      const free = SAB_SPOTS.filter((id) => this.places[id] && !this.sabs.some((s) => s.place === id) && this.places[id].distanceTo(f.pos) > 15);
      const id = free[Math.floor(Math.random() * free.length)];
      if (id) {
        const g = new Gull(1.0);
        const pos = this.places[id].clone().add(new Vector3(0.8, 0, 0.6));
        const from = pos.clone().add(new Vector3(30, 25, 30));
        g.root.position.copy(from);
        this.scene.add(g.root);
        this.sabs.push({ g, place: id, pos, leave: 0, from });
        this.ui.toast(`A gull is squatting on ${NICE[id] ?? id}. Crew earn less while gulls bother the routes`);
      }
    }
    for (const s of [...this.sabs]) {
      const g = s.g;
      if (s.leave) {
        s.leave += dt;
        g.root.position.add(new Vector3(0, 6 * dt, 14 * dt).applyAxisAngle(new Vector3(0, 1, 0), g.root.rotation.y));
        g.fly(dt, 1, 0);
        if (s.leave > 4) { this.scene.remove(g.root); free(g.root); this.sabs = this.sabs.filter((x) => x !== s); }
        continue;
      }
      // glide in, then stand guard, squawking at anything that comes close
      const d = s.pos.clone().sub(g.root.position);
      if (d.length() > 0.2 + g.standHeight) {
        const step = Math.min(d.length(), 12 * dt);
        g.root.position.add(d.setLength(step));
        g.root.rotation.y = Math.atan2(d.x, d.z);
        g.fly(dt, 0.4, 0);
      } else {
        g.root.position.copy(s.pos).add(new Vector3(0, g.standHeight, 0));
        const to = f.pos.clone().sub(s.pos);
        g.perch(dt, to.length() < 12 ? MathUtils.clamp(Math.atan2(to.x, to.z) - g.root.rotation.y, -1, 1) : 0);
      }
    }
  }

  private shoo(s: { g: Gull; pos: Vector3; leave: number }) {
    const lines = ['SKRAA! Fine, fine!', 'Gristle will hear about this!', 'This is gull territory! ...Was.', 'Ow, my dignity!'];
    this.ui.say(lines[Math.floor(Math.random() * lines.length)], s.pos.clone().add(new Vector3(0, 0.6, 0)), 'Gull');
    this.ui.sound('cheer');
    s.leave = 0.001;
    s.g.root.rotation.y += Math.PI;
    this.j.story.shoo = (this.j.story.shoo ?? 0) + 1;
    this.ui.reward(15, 1);
    this.sabCD = Math.min(this.sabCD, 8);
  }

  // ------------------------------------------------------------------ chapter 4: Gristle
  private async showdown() {
    this.lock = 99;
    const at = this.gPos.clone().add(new Vector3(0, 0.5, 0));
    const lines = [
      'You. Again. With your CREW. Your nests. Your little lanterns.',
      'My gulls are going hungry, Fish-lips. Nobody rides Gull Express any more.',
      'So here is how it goes...',
    ];
    lines.forEach((l, i) => this.later(i * 2700, () => { this.ui.say(l, at, GRISTLE); this.ui.sound('bump'); }));
    await new Promise((r) => this.later(lines.length * 2700, r as any));
    const cost = 600;
    const pick = await this.ui.choose('Settle it with Gristle', 'Gristle is proud, broke and very loud. You could offer him a job, or chase him and his gulls out of the harbour for good.', [
      { label: `Offer him a job (${cost} Coins signing bonus${this.j.coins < cost ? `, you have ${this.j.coins}` : ''})`, disabled: this.j.coins < cost },
      { label: 'Chase him out of the harbour' },
      { label: 'Think it over' },
    ]);
    if (pick === 2) { this.lock = 2; this.ui.say('Take your time. I\'ll be right here. Being magnificent.', at, GRISTLE); return; }
    if (pick === 0 && this.j.coins >= cost) {
      this.j.coins -= cost;
      this.j.story.gristle = 1;
      this.ui.hireGristle();
      this.endCh4('Gristle joins Pelican Air', 'Gull Express is no more. Its pilots now work for you.', false);
      this.lock = 99;
      this.ui.say('...A job. With a cap? A REAL captain\'s cap?', at, GRISTLE);
      this.later(2800, () => this.ui.say('Fine. But I fly the harbour route. And nobody calls me Fish-lips.', at, GRISTLE));
      this.later(5600, () => {
        this.lock = 0;
        this.ui.banner('Gristle joins Pelican Air', 'Gull Express is no more. Its pilots now work for you.');
        this.ui.sound('levelup');
        this.later(4500, () => { this.ui.banner('Chapter 5: The takeover', 'Chapter 4 complete'); this.ui.sound('levelup'); this.sync(); });
      });
    } else {
      this.ui.say('Chase ME? HAH! Catch me if you can!', at, GRISTLE);
      this.later(1200, () => this.startChase());
    }
  }

  private startChase() {
    const P = (x: number, y: number, z: number) => new Vector3(x, y, z);
    const s = this.gPos.clone();
    this.chase = new CatmullRomCurve3([s, P(-20, 14, -14), P(-46, 18, 10), P(-30, 12, 46), P(4, 16, 58), P(38, 22, 40), P(44, 14, 6), P(20, 20, -40), P(-6, 24, -90), P(-30, 18, -60), P(-40, 14, -10), P(-10, 12, 20), P(20, 14, 30)], true, 'centripetal');
    this.chaseS = 0; this.chaseHeld = 0; this.chaseLost = 0;
    this.chasing = true;
    this.gMode = 'fleeing';
    this.lock = 0; // the showdown's "Listening..." lock must not block snacks during the race
    this.ui.toast('Stay close behind him for 25 seconds');
    this.ui.sound('cheer');
  }

  /** Chapter 4 done: state and save first, celebration after (an app switch must not lose it). */
  private endCh4(title: string, sub: string, announce = true) {
    this.chasing = false;
    this.c4 = 3;
    this.j.chapter = 5;
    this.lock = 0;
    this.ui.reward(1500, 10);
    this.ui.save();
    if (!announce) return;
    this.ui.banner(title, sub);
    this.ui.sound('levelup');
    this.later(4500, () => { this.ui.banner('Chapter 5: The takeover', 'Chapter 4 complete'); this.ui.sound('levelup'); this.sync(); });
  }

  private updateGristle(dt: number, f: Flight) {
    const g = this.gristle;
    if (this.gMode === 'hidden' || this.gMode === 'gone') return;
    g.root.visible = true;
    if (this.gMode === 'arriving') {
      this.gT += dt / 7;
      const k = MathUtils.smootherstep(Math.min(1, this.gT), 0, 1);
      const prev = this.gPos.clone();
      this.gPos.lerpVectors(this.gFrom, this.gTo, k);
      const d = this.gPos.clone().sub(prev);
      if (d.lengthSq() > 1e-6) this.gYaw = Math.atan2(d.x, d.z);
      g.fly(dt, 0.8, 0);
      if (this.gT >= 1) { this.gMode = 'hidden'; g.root.visible = false; }
    } else if (this.gMode === 'fleeing' && this.chase) {
      const total = this.chase.getLength();
      const dist = f.pos.distanceTo(this.gPos);
      // he's fast when you're close and dawdles when you fall back, so a good chase is always on
      const v = MathUtils.clamp(7 + (30 - dist) * 0.3, 7, 13.8);
      this.chaseS = (this.chaseS + v * dt) % total;
      const u = this.chaseS / total;
      const p = this.chase.getPointAt(u), q = this.chase.getPointAt((u + 0.005) % 1);
      this.gPos.copy(p);
      const yaw = Math.atan2(q.x - p.x, q.z - p.z);
      const turn = MathUtils.euclideanModulo(yaw - this.gYaw + Math.PI, Math.PI * 2) - Math.PI;
      this.gYaw += turn * Math.min(1, dt * 6);
      g.fly(dt, q.y > p.y ? 1 : 0.3, MathUtils.clamp(-turn * 3, -0.7, 0.7));
      // only counts while you're on his tail, not out in front of him
      const behind = (f.pos.x - p.x) * (q.x - p.x) + (f.pos.z - p.z) * (q.z - p.z) < 0;
      if (f.mode !== 'perched' && dist < 16 && behind) { this.chaseHeld += dt; this.chaseLost = 0; }
      else this.chaseLost += dt;
      this.ui.goal(f.mode === 'perched' ? 'Take off! Chase Gristle!' : dist < 16 && !behind ? 'Too far ahead! Get behind him' : dist < 16 ? `On his tail! ${Math.ceil(Math.max(0, 25 - this.chaseHeld))}s to go` : `Catch up with Gristle! (${Math.round(dist)} m)`);
      if (this.chaseHeld >= 25) {
        this.ui.say('ENOUGH! You win! The harbour is yours! We\'re going to... the landfill. It\'s nice there.', this.gPos, GRISTLE);
        this.gFrom.copy(this.gPos); this.gTo.copy(this.gPos).add(new Vector3(-120, 40, 160)); this.gMode = 'arriving'; this.gT = 0;
        this.endCh4('Gristle flies off', 'Gull Express has left the harbour for good');
      } else if (this.chaseLost > 12) {
        this.chasing = false;
        this.lock = 2;
        this.ui.toast('Gristle got away. He went back to the main pier to gloat');
        this.gPos.copy(this.places['main pier end']).add(new Vector3(-1.3, 0, -1.6));
        this.gMode = 'perched'; this.gYaw = Math.PI;
      }
    } else if (this.gMode === 'perched') {
      const to = f.pos.clone().sub(this.gPos);
      const look = to.length() < 14 ? MathUtils.clamp(MathUtils.euclideanModulo(Math.atan2(to.x, to.z) - this.gYaw + Math.PI, Math.PI * 2) - Math.PI, -1.2, 1.2) : 0;
      g.perch(dt, look);
    }
    g.root.position.copy(this.gPos).add(new Vector3(0, this.gMode === 'perched' ? g.standHeight : 0, 0));
    g.root.rotation.y = this.gYaw;
  }

  // ------------------------------------------------------------------ chapter 5
  private bartleby() {
    this.lock = 99;
    const at = this.bart!.group.position.clone().add(new Vector3(0, 0.5, 0));
    const lines = [
      'Psst. Pelican. Greyline is unveiling the mall plans tomorrow night. On the main pier.',
      'Their surveyors have staked out the whole harbour. Pull up every stake.',
      'Then fly our friends to the unveiling. Pip, Pennywhistle, Doris, Clementine. They know what to do.',
      'And in all the commotion... you take the plans. And the harbour keeps them. Forever.',
    ];
    lines.forEach((l, i) => this.later(i * 3000, () => { this.ui.say(l, at, BART); this.ui.sound('ui'); }));
    this.later(lines.length * 3000, () => {
      this.c5 = 1; this.lock = 0;
      this.sync();
      this.ui.toast('Orange survey stakes: on roofs, a boat, the fountain and the market');
      this.ui.save();
    });
  }

  private stakeCount() { const m = this.j.story.stakes ?? 0; return STAKES.filter((_, i) => m & (1 << i)).length; }

  private placeStakes() {
    const wood = new MeshStandardNodeMaterial({ color: 0x9b7b55, roughness: 0.85 });
    const ribbon = new MeshStandardNodeMaterial({ color: 0xff5a14, roughness: 0.6, side: DoubleSide });
    ribbon.positionNode = positionLocal.add(vec3(0, 0, sin(time.mul(5).add(positionLocal.x.mul(12))).mul(0.04).mul(positionLocal.x.add(0.2))));
    const tagM = new MeshStandardNodeMaterial({ roughness: 0.6 }); tagM.colorNode = texture(signTex(['GREYLINE', 'SURVEY · DO NOT REMOVE'], '#f4f1ea', '#1c2a36', 256, 128)).rgb;
    const m = this.j.story.stakes ?? 0;
    STAKES.forEach((id, i) => {
      const p = this.places[id];
      if (!p || m & (1 << i)) return;
      const g = new Group();
      const stake = new Mesh(new BoxGeometry(0.06, 1.1, 0.06), wood); stake.position.y = 0.55; g.add(stake);
      const tip = new Mesh(new ConeGeometry(0.045, 0.1, 4), wood); tip.position.y = 1.15; g.add(tip);
      const rib = new Mesh(new PlaneGeometry(0.4, 0.1, 6, 1), ribbon); rib.position.set(0.2, 1.0, 0); g.add(rib);
      const tag = new Mesh(new BoxGeometry(0.22, 0.11, 0.01), tagM); tag.position.set(0, 0.7, 0.04); g.add(tag);
      g.position.copy(p).add(new Vector3(1.0, 0, -0.6));
      g.traverse((o: any) => { if (o.isMesh) o.castShadow = true; });
      this.scene.add(g);
      const b = new Beacon(10, 0.5); b.setColor(0xff5a14); b.group.position.copy(g.position); this.scene.add(b.group);
      this.stakes.push({ id, g, beacon: b });
    });
  }

  private clearStakes() { for (const s of this.stakes) { this.scene.remove(s.g, s.beacon.group); } this.stakes = []; }

  private pullStake(s: { id: string; g: Group; beacon: Beacon }) {
    const i = STAKES.indexOf(s.id);
    this.j.story.stakes = (this.j.story.stakes ?? 0) | (1 << i);
    this.scene.remove(s.g, s.beacon.group);
    this.stakes = this.stakes.filter((x) => x !== s);
    this.ui.sound('pickup');
    this.ui.reward(20, 1);
    if (this.stakeCount() >= STAKES.length) {
      this.c5 = 2;
      this.sync();
      this.ui.banner('Every stake is gone', 'Now fly your friends to the unveiling');
      this.ui.sound('levelup');
      this.respawnAt = 0;
    } else this.ui.toast(`Stake pulled (${this.stakeCount()}/${STAKES.length})`);
    this.ui.save();
  }

  private buildTent() {
    const g = new Group();
    const P = this.places['main pier end'];
    const canvas = new MeshStandardNodeMaterial({ color: 0xf2f0ea, roughness: 0.8, side: DoubleSide });
    const pole = new MeshStandardNodeMaterial({ color: 0x9aa0a6, roughness: 0.35, metalness: 0.8 });
    // a white gazebo with a pointed roof, a banner, and an easel with the plans
    for (const [dx, dz] of [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]]) { const p = new Mesh(new CylinderGeometry(0.03, 0.03, 2.3, 6), pole); p.position.set(dx, 1.15, dz); g.add(p); }
    const roof = new Mesh(new ConeGeometry(1.95, 0.9, 4, 1, true), canvas); roof.position.y = 2.75; roof.rotation.y = Math.PI / 4; g.add(roof);
    for (const [dx, dz, r] of [[0, -1.3, 0], [0, 1.3, 0], [-1.3, 0, 1], [1.3, 0, 1]]) { const v = new Mesh(new PlaneGeometry(2.6, 0.3), canvas); v.position.set(dx, 2.18, dz); v.rotation.y = r * Math.PI / 2; g.add(v); }
    const banM = new MeshStandardNodeMaterial({ roughness: 0.7 }); banM.colorNode = texture(signTex(['GREYLINE DEVELOPMENTS', 'Harbour Mall & Parking · Coming soon'], '#1c2a36', '#f4f1ea')).rgb;
    const ban = new Mesh(new PlaneGeometry(2.4, 0.6), banM); ban.position.set(0, 2.18, 1.32); g.add(ban);
    // easel with a rendering of the mall
    const easelM = new MeshStandardNodeMaterial({ color: 0x5b4632, roughness: 0.7 });
    for (const sx of [-1, 1]) { const l = new Mesh(new BoxGeometry(0.04, 1.6, 0.04), easelM); l.position.set(sx * 0.4, 0.8, 0.3); l.rotation.z = sx * -0.12; g.add(l); }
    const back = new Mesh(new BoxGeometry(0.04, 1.5, 0.04), easelM); back.position.set(0, 0.75, -0.1); back.rotation.x = 0.3; g.add(back);
    const artC = document.createElement('canvas'); artC.width = 512; artC.height = 360;
    const k = artC.getContext('2d')!;
    k.fillStyle = '#dfe8ef'; k.fillRect(0, 0, 512, 360);
    k.fillStyle = '#9aa7b2'; k.fillRect(40, 150, 430, 160); k.fillStyle = '#7d8a96'; for (let i = 0; i < 9; i++) k.fillRect(60 + i * 46, 180, 30, 100);
    k.fillStyle = '#4d5a66'; k.fillRect(170, 90, 170, 60);
    k.fillStyle = '#1c2a36'; k.font = 'bold 34px Helvetica'; k.textAlign = 'center'; k.fillText('HARBOUR MALL', 256, 50);
    k.fillStyle = '#c0392b'; k.font = 'bold 20px Helvetica'; k.fillText('(old piers removed)', 256, 340);
    const art = new CanvasTexture(artC); art.colorSpace = SRGBColorSpace;
    const artM = new MeshStandardNodeMaterial({ roughness: 0.6 }); artM.colorNode = texture(art).rgb;
    const board = new Mesh(new BoxGeometry(1.0, 0.72, 0.03), artM); board.position.set(0, 1.25, 0.32); board.rotation.x = -0.12; g.add(board);
    // rolled plans in a tube on a little table
    const table = new Mesh(new BoxGeometry(0.8, 0.05, 0.5), easelM); table.position.set(0.9, 0.75, -0.5); g.add(table);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const l = new Mesh(new BoxGeometry(0.04, 0.75, 0.04), easelM); l.position.set(0.9 + sx * 0.35, 0.37, -0.5 + sz * 0.2); g.add(l); }
    this.plans = new Mesh(new CylinderGeometry(0.05, 0.05, 0.6, 12), new MeshStandardNodeMaterial({ color: 0x3d7fb5, roughness: 0.5 }));
    this.plans.rotation.z = Math.PI / 2; this.plans.position.set(0.9, 0.82, -0.5); g.add(this.plans);
    g.position.copy(P).add(new Vector3(0, 0, -4.5));
    g.traverse((o: any) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.scene.add(g);
    this.tent = g;
    this.plansBeacon.group.position.copy(g.position).add(new Vector3(0.9, 0.8, -0.5));
  }
  private plans: Mesh | null = null;

  private grabPlans() {
    this.c5 = 4;
    if (this.plans) this.plans.visible = false;
    this.ui.carryPlans(true);
    this.ui.sound('pickup');
    this.ui.banner('You have the plans!', 'Fly them out over the deep water');
    const P = this.places['main pier end'];
    this.ui.say('HEY! That bird took the PLANS!', P.clone().add(new Vector3(0, 2.5, 3)), 'A human (muffled)');
    this.later(2200, () => this.ui.say('Squeak! (Pip is up a trouser leg.)', P.clone().add(new Vector3(1, 0.5, 2)), 'Pip'));
    this.later(4200, () => this.ui.say('RIBBIT x40', P.clone().add(new Vector3(-1, 0.3, 1)), 'Doris'));
    this.ui.save();
  }

  private dropPlans(f: Flight) {
    this.c5 = 5;
    this.j.chapter = 6;
    this.ui.carryPlans(false);
    this.ui.sound('cheer');
    this.ui.say('(Splash.)', f.pos.clone().setY(0.5), '');
    this.ui.reward(1000, 20);
    this.ui.goal('The harbour is safe. Pelican Air flies on');
    this.later(900, () => { this.ui.banner('The plans are gone', 'Greyline gives up on the harbour'); this.ui.sound('levelup'); });
    this.later(1600, () => this.ui.ending());
    this.sync();
    this.ui.save();
  }
}
