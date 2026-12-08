// @ts-nocheck -- TSL uniform typing; game logic is checked in game.ts
// Pelican story, chapters 1-2 (design doc "Story mode").
// Ch1 "Nobody": first ride, become Known, build a proper nest.
// Ch2 "Making a name": meet Captain Gristle, beat him in a race to the Old Town
// clock tower, open the booking board at the village.
import { Scene, Vector3, MathUtils, CatmullRomCurve3, Mesh, TorusGeometry, MeshBasicNodeMaterial, AdditiveBlending, DoubleSide, Color } from 'three/webgpu';
import { uniform, vec3, sin, time } from 'three/tsl';
import type { Flight } from './flight';
import type { PelicanJourney } from './save';
import { trustLevel } from './jobs';
import { Gull } from '../animals/gull';
import { Beacon } from './beacon';

export interface StoryUI {
  say(text: string, at: Vector3, who?: string): void;
  goal(text: string): void;
  toast(text: string): void;
  banner(title: string, sub: string): void;
  sound(name: 'pickup' | 'coin' | 'refuse' | 'levelup' | 'cheer' | 'ui' | 'bump'): void;
  reward(coins: number, trust: number): void;
  buildBoard(): void;
}

export const CHAPTERS = [
  { n: 1, title: 'Nobody', sub: 'Beg for rides. Earn a little trust. Fix up one nest.' },
  { n: 2, title: 'Making a name', sub: 'A rival rules the harbour sky. Show him who flies best.' },
  { n: 3, title: 'Going pro', sub: 'Rush jobs, night flights, and a passenger with a secret.' },
  { n: 4, title: 'The boss', sub: 'Hire pilots. Gristle\'s gulls will not like it.' },
  { n: 5, title: 'The takeover', sub: 'Greyline wants the harbour. Uncle Bartleby has a plan.' },
  { n: 6, title: 'Pelican Air', sub: 'The harbour is safe. Keep flying.' },
];

const GRISTLE = 'Captain Gristle';

/** Chapter 3 story flight: Pip's uncle, who has seen plans he shouldn't have. */
const BARTLEBY = {
  id: 'bartleby', name: 'Uncle Bartleby', kind: 'mouse', regular: true, story: true, likesThrills: false, tipMul: 2, tipNote: 'and a warning', unlock: 1,
  lines: {
    ask: ['Psst. You are the pelican Pip talks about? Get me to the old pier. Quietly.'],
    pick: ['I was in the office under the clock tower. Humans with drawings. Lots of drawings.', 'They had a name on every page: GREYLINE DEVELOPMENTS.'],
    scared: ['Not so steep! I am carrying secrets!'], thrill: [],
    bump: ['Careful! If I fall, nobody hears what I saw!'],
    thanks: ['They want to knock down the piers. YOUR pier. And the market. Tell everyone.'],
    refuse: ['Not now. Someone is watching.'],
  },
};
const BOARD_COST = 150;

/** Race checkpoints, harbour to Old Town, then land on the clock tower balcony. */
const RING_PTS = [
  new Vector3(-10, 8, 2), new Vector3(-15, 15, -20), new Vector3(-6, 19, -54), new Vector3(0, 12, -80), new Vector3(0, 15, -101),
];

class Ring {
  readonly mesh: Mesh;
  private a = uniform(1);
  private c = uniform(new Color(0xffa040));
  constructor(public pos: Vector3, yaw: number) {
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fog: false });
    m.colorNode = vec3(this.c).mul(sin(time.mul(3)).mul(0.2).add(0.9)).mul(this.a);
    this.mesh = new Mesh(new TorusGeometry(3.2, 0.14, 10, 64), m);
    this.mesh.position.copy(pos);
    this.mesh.rotation.y = yaw;
    this.mesh.renderOrder = 6;
    this.mesh.userData.noShadow = true;
  }
  set(alpha: number, next: boolean) { this.a.value = alpha; this.c.value.setHex(next ? 0xffa040 : 0x9ad0ff); this.mesh.visible = alpha > 0.01; }
}

type RaceState = 'off' | 'countdown' | 'on' | 'done';

export class Story {
  readonly gristle = new Gull(1.5);
  private gPos = new Vector3();
  private gYaw = 0;
  private gMode: 'hidden' | 'arriving' | 'perched' | 'racing' | 'returning' = 'hidden';
  private gT = 0;
  private gFrom = new Vector3();
  private gTo = new Vector3();
  private rings: Ring[] = [];
  private finish = new Beacon(14, 1.2);
  private curve: CatmullRomCurve3 | null = null;
  private gS = 0; // distance flown along the race curve
  race: RaceState = 'off';
  private raceT = 0;
  private nextRing = 0;
  private timers: number[] = [];
  private talkLock = 0;
  private nestNote = false;
  private missWarnAt = 0;
  private falseStart = false;
  /** World position the story wants the player near right now (for quieting job hints). */
  private t = 0;

  constructor(private scene: Scene, private j: PelicanJourney, private ui: StoryUI, private spots: { pierEnd: Vector3; tower: Vector3; home: Vector3 }) {
    scene.add(this.gristle.root);
    this.gristle.root.visible = false;
    RING_PTS.forEach((p, i) => {
      const next = RING_PTS[i + 1] ?? spots.tower;
      const prev = RING_PTS[i - 1] ?? spots.pierEnd;
      const yaw = Math.atan2(next.x - prev.x, next.z - prev.z);
      const r = new Ring(p, yaw);
      r.set(0, false);
      scene.add(r.mesh);
      this.rings.push(r);
    });
    this.finish.setColor(0xffa040);
    this.finish.group.position.copy(spots.tower);
    this.finish.setAlpha(0);
    scene.add(this.finish.group);
    j.story ??= {};
    if (j.chapter >= 2) this.enterCh2(false);
  }

  dispose() {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.scene.remove(this.gristle.root);
    const free = (o: any) => o.traverse?.((m: any) => { if (m.isMesh) { m.geometry.dispose(); (Array.isArray(m.material) ? m.material : [m.material]).forEach((x: any) => x.dispose()); } });
    free(this.gristle.root);
    for (const r of this.rings) { this.scene.remove(r.mesh); free(r.mesh); }
    this.scene.remove(this.finish.group);
  }

  private later(ms: number, fn: () => void) { this.timers.push(window.setTimeout(fn, ms)); }
  private get step() { return this.j.story.c2 ?? 0; }
  private set step(v: number) { this.j.story.c2 = v; }
  /** Supplied by the game: the clock tower balcony solid, for the finish auto-landing. */
  towerSolid: (() => any) | null = null;
  get racing() { return this.race === 'countdown' || this.race === 'on'; }

  /** Chapter progress lines for the journal and pause screen. */
  objectives(): Array<[string, boolean]> {
    const j = this.j;
    if (j.chapter <= 1) return [
      ['Give your first ride', j.tutorial >= 99],
      ['Become Known (25 trust)', trustLevel(j.trust) >= 2],
      ['Build a proper nest (Upgrades, Home)', j.upgrades.nest >= 1],
    ];
    if (j.chapter === 2) return [
      ['Meet the big gull on the main pier', this.step >= 2],
      ['Beat Captain Gristle to the clock tower', this.step >= 3],
      [`Open the booking board at your village (${BOARD_COST} Coins)`, this.step >= 4],
    ];
    if (j.chapter === 3) return [
      ['Become a Favorite (150 trust)', trustLevel(j.trust) >= 4],
      [`Deliver 3 rush jobs on time (${Math.min(3, j.story.rush ?? 0)}/3)`, (j.story.rush ?? 0) >= 3],
      ['Buy the headlamp for night flights (Upgrades, Gear)', (j.upgrades.lamp ?? 0) >= 1],
      ['Fly a passenger at night (rest at your nest to wait for dark)', (j.story.night ?? 0) >= 1],
      ['Story flight: a mouse with something to tell you', (j.story.c3 ?? 0) >= 2],
    ];
    return [
      ['Build crew nests at your village', (j.builds.crewnests ?? 0) >= 1],
      ['Open the hiring hall (Upgrades, Crew)', (j.upgrades.crewT ?? 0) >= 1],
      ['Hire your first pilot (market notice board)', (j.crew?.length ?? 0) >= 1],
      [`Grow a crew of 3 (${Math.min(3, j.crew?.length ?? 0)}/3)`, (j.crew?.length ?? 0) >= 3],
      ['More of the story arrives in the next update', false],
    ];
  }

  // ------------------------------------------------------------------ chapter flow
  private checkCh1() {
    const j = this.j;
    if (j.chapter !== 1 || j.tutorial < 99) return;
    if (trustLevel(j.trust) >= 2 && j.upgrades.nest < 1 && !this.nestNote && j.coins >= 100) {
      this.nestNote = true;
      this.ui.toast('Chapter goal: build a proper nest. Open ☰ then Upgrades');
    }
    if (trustLevel(j.trust) >= 2 && j.upgrades.nest >= 1) {
      j.chapter = 2;
      this.ui.banner(`Chapter 2: ${CHAPTERS[1].title}`, 'Chapter 1 complete');
      this.ui.sound('levelup');
      this.later(3800, () => this.enterCh2(true));
    }
  }

  private enterCh2(fresh: boolean) {
    if (this.step >= 3) { this.parkGristleAtTower(); return; }
    // Gristle shows up at the end of the main pier and waits for you
    this.gristle.root.visible = true;
    const perch = this.spots.pierEnd.clone().add(new Vector3(-1.3, 0, -1.6));
    if (fresh) {
      this.gFrom.set(perch.x + 40, perch.y + 28, perch.z + 50);
      this.gTo.copy(perch);
      this.gMode = 'arriving'; this.gT = 0;
      this.later(900, () => this.ui.toast('A big gull just landed on the main pier...'));
    } else {
      this.gPos.copy(perch); this.gMode = 'perched';
    }
    this.gYaw = Math.PI;
  }

  private parkGristleAtTower() {
    // after the race he sulks on the clock tower parapet, watching you
    this.gristle.root.visible = true;
    this.gPos.copy(this.spots.tower).add(new Vector3(3.6, 0, 0.6));
    this.gMode = 'perched';
    this.gYaw = 0;
  }

  /** Every delivery reports here: chapter 3 counts rush and night flights, and finishes on the story flight. */
  onDelivered(info: { id: string; rush: boolean; onTime: boolean; night: boolean }) {
    const st = this.j.story;
    if (this.j.chapter !== 3) return;
    if (info.rush && info.onTime) { st.rush = (st.rush ?? 0) + 1; if (st.rush <= 3) this.ui.toast(`Rush delivered on time (${st.rush}/3)`); }
    if (info.night && !(st.night >= 1)) { st.night = 1; this.ui.toast('Chapter goal: night flight done'); }
    if (info.id === 'bartleby') {
      st.c3 = 2;
      this.j.chapter = 4; // saved with this delivery; only the banner waits
      this.later(2500, () => {
        this.ui.banner('Greyline Developments', 'Chapter 3 complete');
        this.ui.sound('levelup');
        this.later(4200, () => { this.ui.banner(`Chapter 4: ${CHAPTERS[3].title}`, 'Hire your first pilots'); this.ui.sound('levelup'); });
      });
    }
  }

  /** The story flight passenger, spawned through the jobs system when chapter 3's other goals are done. */
  spawnStoryFlight: ((def: any, from: string, to: string) => void) | null = null;
  hasJob: ((id: string) => boolean) | null = null;
  private respawnAt = 0;

  private checkCh3() {
    const j = this.j, st = j.story;
    if (j.chapter === 3 && (st.c3 ?? 0) >= 2) j.chapter = 4; // older saves stuck after the story flight
    if (j.chapter !== 3) return;
    // the story passenger must always be somewhere: respawn him if he was dropped or the game reloaded
    if (st.c3 === 1 && this.hasJob && !this.hasJob('bartleby') && this.spawnStoryFlight && this.t > this.respawnAt) {
      this.respawnAt = this.t + 5;
      this.spawnStoryFlight(BARTLEBY, 'north roof', 'old pier');
    }
    if ((st.c3 ?? 0) >= 1) return;
    if (trustLevel(j.trust) >= 4 && (st.rush ?? 0) >= 3 && (st.night ?? 0) >= 1 && (j.upgrades.lamp ?? 0) >= 1 && this.spawnStoryFlight) {
      st.c3 = 1;
      this.spawnStoryFlight(BARTLEBY, 'north roof', 'old pier');
      this.ui.toast('Someone is waiting on the rooftops by the clock tower...');
    }
  }

  /** Called after each delivery and upgrade so chapter goals advance right away. */
  poke() { this.checkCh1(); }

  // ------------------------------------------------------------------ per frame
  /** Returns an action label when the story has something to do here, else null. */
  update(dt: number, f: Flight, action: boolean, carrying: boolean): string | null {
    this.t += dt;
    this.talkLock = Math.max(0, this.talkLock - dt);
    this.checkCh1();
    this.checkCh3();
    if (this.j.chapter >= 4) this.gristle.root.visible = false; // chapter 4 on: the finale has its own Gristle
    else this.updateGristle(dt, f);
    if (this.j.chapter !== 2) return null;
    if (this.racing || this.race === 'done') return this.updateRace(dt, f);
    const near = (p: Vector3, r: number) => Math.hypot(f.pos.x - p.x, f.pos.z - p.z) < r && Math.abs(f.pos.y - p.y) < 2.5;
    const grounded = f.mode === 'perched';
    if (this.step <= 1 && this.gMode === 'perched' && grounded && near(this.gPos, 6.5) && !this.talkLock) {
      if (action) this.talk();
      return 'Talk to the gull';
    }
    if (this.step === 2 && this.gMode === 'perched' && grounded && near(this.gPos, 6.5) && !this.talkLock) {
      if (carrying) return null;
      if (action) this.startCountdown(f);
      return 'Race Gristle';
    }
    if (this.step === 3 && grounded && near(this.spots.home, 6) && !carrying) {
      if (this.j.coins < BOARD_COST) return null;
      if (action) {
        this.j.coins -= BOARD_COST;
        this.step = 4;
        this.ui.buildBoard();
        this.ui.sound('levelup');
        this.ui.banner('Booking board open', 'Chapter 2 complete');
        this.j.chapter = 3;
        this.later(3800, () => { this.ui.banner(`Chapter 3: ${CHAPTERS[2].title}`, 'Chapter 2 complete'); this.ui.sound('levelup'); });
        this.later(7600, () => this.ui.toast(trustLevel(this.j.trust) >= 3 ? 'Rush jobs (red lights) pay double if you are quick' : 'Become Trusted to unlock rush jobs'));
      }
      return `Build the booking board (${BOARD_COST})`;
    }
    return null;
  }

  /** Job hints and new passengers pause only while the story needs the player's full attention. */
  wantsQuiet(f: Flight, carrying: boolean) {
    if (this.racing) return true;
    if (carrying || this.j.chapter !== 2) return false;
    if (this.step <= 1) return this.gMode === 'perched' || this.gMode === 'arriving';
    if (this.step === 2) return this.gMode === 'perched' && f.pos.distanceTo(this.gPos) < 30;
    return false;
  }

  /** The story's goal line, when it has one that should beat the job hints. */
  goal(carrying: boolean): string | null {
    if (this.racing) return null; // the race writes its own goal
    if (carrying || this.j.chapter !== 2) return null;
    if (this.step <= 1 && this.gMode === 'perched') return 'A big gull is waiting at the end of the main pier';
    if (this.step === 2) return 'Rematch: land next to Gristle at the main pier end';
    if (this.step === 3) return this.j.coins >= BOARD_COST ? `Land at your village to open the booking board (${BOARD_COST} Coins)` : null;
    return null;
  }

  target(carrying: boolean): { pos: Vector3; label: string } | null {
    if (this.race === 'on') {
      const r = this.rings[this.nextRing];
      return r ? { pos: r.pos, label: `Ring ${this.nextRing + 1}` } : { pos: this.spots.tower, label: 'Clock tower' };
    }
    if (carrying || this.j.chapter !== 2) return null;
    if (this.step <= 1 && this.gMode === 'perched') return { pos: this.gPos, label: 'Gristle' };
    if (this.step === 3 && this.j.coins >= BOARD_COST) return { pos: this.spots.home, label: 'Village' };
    return null;
  }

  private talk() {
    const at = this.gPos.clone().add(new Vector3(0, 0.4, 0));
    this.talkLock = 99;
    const lines = this.step === 0 ? [
      'Well, well. A pelican running a taxi. In MY harbour.',
      'Captain Gristle. Gull Express. Cheaper than you, faster than you. We only drop SOME of our passengers.',
      'Tell you what, Fish-lips. Race me to the clock tower in Old Town. Through my rings.',
      'You win, you keep flying here. I win, you find another harbour.',
    ] : ['Back again? Ready to lose properly?'];
    lines.forEach((l, i) => this.later(i * 2600, () => { this.ui.say(l, at, GRISTLE); this.ui.sound('bump'); }));
    this.later(lines.length * 2600, () => { this.step = 2; this.talkLock = 0; this.ui.goal('Tap Race when you are ready'); });
  }

  // ------------------------------------------------------------------ race
  private startCountdown(f: Flight) {
    this.race = 'countdown';
    this.falseStart = false;
    this.raceT = 0;
    this.nextRing = 0;
    this.gS = 0;
    const pts = [this.gPos.clone(), ...RING_PTS.map((p, i) => p.clone().add(new Vector3(i % 2 ? 1.2 : -1.2, 0.6, 0))), this.spots.tower.clone().add(new Vector3(2.2, 0.3, 0.2))];
    pts.splice(1, 0, this.gPos.clone().add(new Vector3(0, 4, -6)));
    this.curve = new CatmullRomCurve3(pts, false, 'centripetal');
    this.rings.forEach((r, i) => r.set(i === 0 ? 1 : 0.35, i === 0));
    this.finish.setAlpha(0.6);
    this.ui.say('On my squawk. Three...', this.gPos.clone().add(new Vector3(0, 0.4, 0)), GRISTLE);
    this.ui.goal('Get ready...');
    this.later(1000, () => this.ui.toast('2'));
    this.later(2000, () => this.ui.toast('1'));
    this.later(3000, () => { if (this.race !== 'countdown') return; this.race = 'on'; this.gMode = 'racing'; if (this.falseStart) this.gS = 12; this.ui.toast('GO! Hold Flap'); this.ui.sound('cheer'); });
    void f;
  }

  private updateRace(dt: number, f: Flight): string | null {
    if (this.race === 'done') return null;
    this.raceT += dt;
    if (this.race === 'countdown') {
      this.ui.goal('Race: wait for GO');
      if (f.mode !== 'perched' && !this.falseStart) { this.falseStart = true; this.ui.say('Oi! No cheating! Wait for the squawk.', this.gPos.clone().add(new Vector3(0, 0.4, 0)), GRISTLE); }
      return null;
    }
    // rings in order
    const r = this.rings[this.nextRing];
    if (r && f.pos.distanceTo(r.pos) < 4.6) {
      r.set(0, false);
      this.nextRing++;
      this.ui.sound('pickup');
      const n = this.rings[this.nextRing];
      if (n) n.set(1, true);
      else this.ui.toast('Last ring! Land on the clock tower balcony');
      this.rings.forEach((x, i) => { if (i > this.nextRing) x.set(0.35, false); });
    }
    const total = this.curve!.getLength();
    const birdProg = this.progressOf(f.pos);
    const gProg = this.gS / total;
    const lead = birdProg - gProg;
    this.ui.goal(this.nextRing < this.rings.length ? `Race · ring ${this.nextRing + 1} of ${this.rings.length} · ${lead > 0 ? 'you lead' : 'Gristle leads'}` : `Race · land on the clock tower · ${lead > 0 ? 'you lead' : 'Gristle leads'}`);
    // finish: reaching the space in front of the balcony counts, and the bird lands itself
    const T = this.spots.tower;
    const inBox = Math.abs(f.pos.x - T.x) < 5 && f.pos.z > T.z - 2 && f.pos.z < T.z + 8 && f.pos.y > T.y - 2.5 && f.pos.y < T.y + 5;
    if (inBox && this.nextRing >= this.rings.length && f.mode !== 'perched') {
      const solid = this.towerSolid?.();
      if (solid) f.perch(T.clone(), Math.PI, solid);
      this.endRace(true);
      return null;
    }
    // player lands on the balcony
    if (f.mode === 'perched' && f.perchedOn?.name === 'clock tower') {
      if (this.nextRing >= this.rings.length) { this.endRace(true); return null; }
      if (this.t > this.missWarnAt) { this.ui.toast(`Missed ring ${this.nextRing + 1}! Go back through it`); this.missWarnAt = this.t + 4; }
    }
    if (this.gS >= total) this.endRace(false);
    return null;
  }

  /** Rough progress 0..1 along the route by the nearest checkpoint passed. */
  private progCache = { t: -1, v: 0 };
  private progressOf(p: Vector3) {
    if (this.progCache.t === this.t) return this.progCache.v;
    const c = this.curve!;
    let best = 0, bd = Infinity;
    for (let i = 0; i <= 60; i++) { const q = c.getPointAt(i / 60); const d = q.distanceToSquared(p); if (d < bd) { bd = d; best = i / 60; } }
    // can't be ahead of the rings you haven't flown through
    const cap = (this.nextRing + 1.5) / (this.rings.length + 2);
    const v = Math.min(best, this.nextRing >= this.rings.length ? 1 : cap);
    this.progCache = { t: this.t, v };
    return v;
  }

  private endRace(won: boolean) {
    this.race = 'done';
    this.rings.forEach((r) => r.set(0, false));
    this.finish.setAlpha(0);
    const at = () => this.gPos.clone().add(new Vector3(0, 0.4, 0));
    if (won) {
      this.step = 3;
      this.ui.sound('levelup');
      this.ui.banner('You beat Gristle!', 'Race won');
      this.ui.reward(80, 8);
      this.later(600, () => this.ui.say('...Beginner\'s luck.', at(), GRISTLE));
      this.later(3200, () => this.ui.say('Fine. Keep your little taxi. For now.', at(), GRISTLE));
      this.later(6000, () => { this.ui.goal(`Save ${BOARD_COST} Coins and open the booking board at your village`); this.race = 'off'; });
      // he lands beside you if he hasn't already
      if (this.gMode === 'racing') { this.gFrom.copy(this.gPos); this.gTo.copy(this.spots.tower).add(new Vector3(3.6, 0, 0.6)); this.gMode = 'arriving'; this.gT = 0; }
    } else {
      this.ui.sound('refuse');
      this.ui.say(Math.random() < 0.5 ? 'HAH! Back to your puddle, Fish-lips.' : 'Too slow! Come back when you have grown some wings.', at(), GRISTLE);
      this.ui.toast('Gristle won. Rematch at the main pier end');
      this.later(4500, () => {
        this.race = 'off';
        this.gFrom.copy(this.gPos);
        this.gTo.copy(this.spots.pierEnd).add(new Vector3(-1.3, 0, -1.6));
        this.gMode = 'returning'; this.gT = 0;
      });
    }
  }

  private updateGristle(dt: number, f: Flight) {
    const g = this.gristle;
    if (this.gMode === 'hidden') return;
    if (this.gMode === 'arriving' || this.gMode === 'returning') {
      const dur = this.gMode === 'arriving' ? 6 : 9;
      this.gT += dt / dur;
      const k = MathUtils.smootherstep(Math.min(1, this.gT), 0, 1);
      const prev = this.gPos.clone();
      this.gPos.lerpVectors(this.gFrom, this.gTo, k);
      this.gPos.y += Math.sin(k * Math.PI) * (this.gMode === 'returning' ? 14 : 4);
      const d = this.gPos.clone().sub(prev);
      if (d.lengthSq() > 1e-6) this.gYaw = Math.atan2(d.x, d.z);
      g.fly(dt, k > 0.85 ? 0.8 : 0.35, 0);
      if (this.gT >= 1) { this.gMode = 'perched'; this.gYaw = this.step >= 3 ? 0 : Math.PI; }
    } else if (this.gMode === 'racing' && this.curve) {
      const total = this.curve.getLength();
      // rubber band: keep it a contest, slower when you fall far behind
      const lead = this.progressOf(f.pos) - this.gS / total;
      const v = MathUtils.clamp(7.2 + lead * 14, 5.6, 10.5) * Math.min(1, 0.35 + this.raceT * 0.4) * (this.gS / total > 0.85 ? 0.75 : 1);
      this.gS = Math.min(total, this.gS + v * dt);
      const u = this.gS / total;
      const p = this.curve.getPointAt(u), q = this.curve.getPointAt(Math.min(1, u + 0.01));
      this.gPos.copy(p);
      const yaw = Math.atan2(q.x - p.x, q.z - p.z);
      const turn = MathUtils.euclideanModulo(yaw - this.gYaw + Math.PI, Math.PI * 2) - Math.PI;
      this.gYaw += turn * Math.min(1, dt * 6);
      g.fly(dt, q.y > p.y + 0.02 ? 1 : 0.25, MathUtils.clamp(-turn * 3, -0.7, 0.7));
      if (u >= 1) { this.gMode = 'perched'; this.gYaw = 0; }
    } else {
      // perched: watch the pelican when it's near
      const to = f.pos.clone().sub(this.gPos);
      const look = to.length() < 14 ? MathUtils.clamp(MathUtils.euclideanModulo(Math.atan2(to.x, to.z) - this.gYaw + Math.PI, Math.PI * 2) - Math.PI, -1.2, 1.2) : 0;
      g.perch(dt, look);
    }
    g.root.position.copy(this.gPos).add(new Vector3(0, this.gMode === 'perched' ? g.standHeight : 0, 0));
    g.root.rotation.y = this.gYaw;
  }
}
