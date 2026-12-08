// Pelican journey, vertical slice: title -> choose -> name -> fly ride jobs.
// Glues flight, jobs, fish, village, HUD, menus, audio and saves together.
import { PerspectiveCamera, Scene, Vector3, MathUtils, Mesh, BoxGeometry, MeshStandardNodeMaterial } from 'three/webgpu';
import type { Harbor } from '../world/harbor';
import type { Pelican } from '../animals/pelican/model';
import { Village } from '../world/village';
import { Flight } from './flight';
import { Input } from './input';
import { ChaseCam } from './chaseCam';
import { Jobs, TRUST_LEVELS, trustLevel } from './jobs';
import { Fishery } from './fish';
import { Beacon } from './beacon';
import { Audio } from './audio';
import { SaveStore, newPelican, type PelicanJourney } from './save';
import { buildPlaces } from './places';
import { Story, CHAPTERS } from './story';
import { Finale } from './finale';
import { Finds } from './finds';
import { ITEMS, BUILDS, WHERE, rollFind, count, add, ORDERS } from './items';
import { TRACKS, owned, nextTier, blocker, canBuy, anyAffordable } from './tracks';
import { CrewFlyers, ROUTES, TRAITS, TROUBLES, candidate, hourly, crewCap, stars, routeMood, routeOk, type Trouble } from './crew';
import { makeCritter, type Critter } from './critters';
import { HUD } from '../ui/hud';
import { titleScreen, chooseScreen, nameScreen, pauseScreen, listScreen, esc, type Screen } from '../ui/screens';
import type { QualitySetting } from '../core/quality';
import { MoleGame, moleNameScreen, newMole } from '../mole/moleGame';

type State = 'title' | 'menu' | 'play' | 'paused';


export interface GameDeps {
  scene: Scene; camera: PerspectiveCamera; canvas: HTMLCanvasElement; harbor: Harbor; pelican: Pelican;
  waterH(x: number, z: number): number;
  getQuality(): QualitySetting; setQuality(q: QualitySetting): void;
  getHour(): number; setHour(h: number): void;
  /** A fresh pelican model for crew pilots. */
  makePelican(): Pelican;
  /** Show or hide the above-ground world (the mole lives underground). */
  setSurface(v: boolean): void;
  /** Compile every visible material now (avoids hitches when a hidden area first appears). */
  compile(): Promise<void>;
}

export class Game {
  state: State = 'title';
  readonly flight: Flight;
  readonly input: Input;
  readonly chase: ChaseCam;
  readonly hud = new HUD();
  readonly audio = new Audio();
  readonly saves = new SaveStore();
  readonly village: Village;
  readonly fish: Fishery;
  jobs: Jobs | null = null;
  story: Story | null = null;
  finale: Finale | null = null;
  private plansAboard = false;
  /** Ending flyby: seconds elapsed, or -1 when not playing. */
  private cine = -1;
  private cineCrowd: Critter[] = [];
  finds: Finds | null = null;
  private biscuit: Critter;
  private pawnPos = new Vector3(22.6, 2.4, -111.0);
  private treeCD: Record<string, number> = {};
  private crewFly: CrewFlyers | null = null;
  private trouble: Trouble | null = null;
  private lastHour = -1;
  private crewEarned = 0;
  private upTab = 0;
  j: PelicanJourney | null = null;
  /** The mole's journey when playing as the mole. */
  mole: MoleGame | null = null;
  city = 0;
  private screens: Record<string, Screen> = {};
  private titleT = 0;
  private settingsBack: () => void = () => {};
  private saveT = 0;
  private marketBeacon = new Beacon(16, 0.7);
  private marketPos = new Vector3(-22, 2.4, -31);

  constructor(private d: GameDeps) {
    this.village = new Village(d.harbor);
    d.scene.add(this.village.root);
    this.village.setTier(0);
    this.marketBeacon.setColor(0x9ad86a);
    this.marketBeacon.group.position.copy(this.marketPos);
    this.marketBeacon.setAlpha(0);
    d.scene.add(this.marketBeacon.group);
    // Biscuit, the old tabby who runs the pawn shop's back counter, sits by the door
    this.biscuit = makeCritter('cat');
    this.biscuit.group.position.set(23.75, 2.4 + 0.17, -111.15);
    this.biscuit.group.rotation.y = -Math.PI / 2 - 0.25;
    this.biscuit.group.scale.setScalar(1.9);
    d.scene.add(this.biscuit.group);
    // her stone doorstep, worn in the middle, with a folded rag to sit on
    const step = new Mesh(new BoxGeometry(0.75, 0.17, 1.3), new MeshStandardNodeMaterial({ color: 0x8b857b, roughness: 0.85 }));
    step.position.set(23.85, 2.4 + 0.085, -111.15);
    step.castShadow = step.receiveShadow = true;
    d.scene.add(step);
    const rag = new Mesh(new BoxGeometry(0.42, 0.025, 0.46), new MeshStandardNodeMaterial({ color: 0x7a3b33, roughness: 1 }));
    rag.position.set(23.78, 2.4 + 0.18, -111.15); rag.rotation.y = 0.2;
    rag.receiveShadow = true;
    d.scene.add(rag);
    this.fish = new Fishery(d.scene, [new Vector3(-30, 0, 30), new Vector3(40, 0, 48), new Vector3(8, 0, 70)]);
    this.flight = new Flight(d.pelican, d.harbor.solids, d.waterH, {
      onFlapBeat: () => this.audio.play('flap'),
      onTakeoff: () => this.audio.play('flap'),
      onLand: (where, q) => this.onLand(where, q),
      onBump: (_s, sp) => { this.audio.play('bump'); this.jobs?.bump(this.flight, sp); if (sp > 6) this.shake = 0.35; },
      onSplash: () => { this.audio.play('splash'); this.jobs?.splash(this.flight); },
      onPlunge: (sp) => this.onPlunge(sp),
    });
    d.scene.add(this.flight.body);
    this.flight.perch(d.harbor.perch, Math.PI, d.harbor.solids.find((s) => s.name === 'piling 1') ?? null);
    this.input = new Input(d.canvas);
    this.chase = new ChaseCam(d.camera, d.waterH, d.harbor.solids);
    this.hud.onPause = () => this.pause();
    this.hud.setVisible(false);
    this.input.setVisible(false);
    document.body.classList.add('game');
    for (const ev of ['pointerdown', 'touchend', 'click']) addEventListener(ev, () => this.audio.unlock(), { capture: true });
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    addEventListener('keydown', () => this.audio.unlock(), { capture: true });
    // save whenever the app goes to the background, in any state but the title (menus included)
    const away = () => { if (this.state === 'title') return; if (this.state === 'play') this.pause(); void this.save(); };
    document.addEventListener('visibilitychange', () => { if (document.hidden) away(); });
    addEventListener('pagehide', away);
  }

  shake = 0;
  /** Slow-motion seconds left (trust level-ups). */
  slow = 0;
  private tiredT = 0;
  private fullNote = false;

  async init() {
    await this.saves.load();
    this.showTitle();
  }

  // ------------------------------------------------------------------ screens
  private swap(name: string | null) {
    for (const [k, s] of Object.entries(this.screens)) if (k !== name) s.hide();
    if (name) this.screens[name].show();
  }

  private showTitle() {
    this.endMole();
    this.j = null;
    this.jobs?.dispose();
    this.jobs = null;
    this.story?.dispose();
    this.story = null;
    this.finale?.dispose();
    this.finale = null;
    this.finds?.dispose();
    this.finds = null;
    this.treeCD = {};
    this.crewFly?.dispose();
    this.crewFly = null;
    this.trouble = null;
    this.village.setBoard(false);
    this.village.setBuilds({});
    this.marketBeacon.setAlpha(0);
    this.flight.perch(this.d.harbor.perch, Math.PI, this.d.harbor.solids.find((s) => s.name === 'piling 1') ?? null);
    this.titleT = 0;
    this.state = 'title';
    this.hud.setVisible(false);
    this.input.setVisible(false);
    const last = this.saves.root.last;
    const lj = last && last.animal === 'pelican' ? this.saves.root.cities[last.city]?.journeys.pelican : undefined;
    const lm = last && last.animal === 'mole' ? this.saves.root.cities[last.city]?.journeys.mole : undefined;
    this.screens.title?.root.remove();
    this.screens.title = titleScreen({
      canContinue: !!(lj || lm),
      continueLabel: lj ? `${lj.name} · ${lj.coins} Coins · Trust ${trustLevel(lj.trust)}` : lm ? `${lm.name} the mole · ${lm.coins} Coins` : '',
      onContinue: () => { this.audio.play('ui'); if (lm) this.startMole(last!.city); else this.startJourney(last!.city); },
      onNew: () => { this.audio.play('ui'); this.swap('choose'); },
      onSettings: () => { this.settingsBack = () => this.swap('title'); this.openSettings(); },
      canLoad: this.saves.root.cities.reduce((n, c) => n + (c.journeys.pelican ? 1 : 0) + (c.journeys.mole ? 1 : 0), 0) > 1,
      onLoad: () => { this.audio.play('ui'); this.openLoad(); },
    });
    this.screens.choose ??= chooseScreen((a) => { this.audio.play('ui'); this.swap(a === 'mole' ? 'molename' : 'name'); }, () => this.swap('title'));
    this.screens.molename ??= moleNameScreen((name) => { this.audio.play('ui'); this.newMoleJourney(name); }, () => this.swap('choose'));
    const full = this.saves.root.cities.length >= 3 && this.saves.root.cities.every((c) => c.journeys.pelican);
    const fullMole = this.saves.root.cities.length >= 3 && this.saves.root.cities.every((c) => c.journeys.mole);
    const mnote = this.screens.molename.root.querySelector('.fullnote');
    if (fullMole && !mnote) this.screens.molename.q('.actions').insertAdjacentHTML('beforebegin', '<p class="fine fullnote">All 3 Cities have a mole. Starting replaces the oldest one.</p>');
    if (!fullMole) mnote?.remove();
    this.screens.name ??= nameScreen((c) => this.newJourney(c.name, c.variant, c.accessory), () => this.swap('choose'), (c) => this.d.pelican.setLook(c.variant, c.accessory));
    this.screens.pause ??= pauseScreen({
      onResume: () => this.resume(),
      onUpgrades: () => (this.mole ? this.openMoleUpgrades() : this.openUpgrades()),
      onJournal: () => (this.mole ? this.openMoleJournal() : this.openJournal()),
      onSettings: () => { this.settingsBack = () => this.swap('pause'); this.openSettings(); },
      onQuit: async () => { await this.save(); this.swap(null); this.showTitle(); },
    });
    this.screens.upgrades ??= listScreen('upgrades', 'Upgrades', () => this.swap(this.state === 'paused' ? 'pause' : null));
    this.screens.journal ??= listScreen('journal', 'Journal', () => this.swap('pause'));
    this.screens.settings ??= listScreen('settings', 'Settings', () => this.settingsBack());
    this.screens.market ??= listScreen('market', 'Animal Market', () => this.closeMarket());
    this.screens.pawn ??= listScreen('pawn', "Biscuit's back counter", () => this.closeMarket());
    this.screens.build ??= listScreen('build', 'Build at the village', () => this.closeMarket());
    this.screens.crew ??= listScreen('crew', 'Crew notice board', () => this.closeMarket());
    const note = this.screens.name.root.querySelector('.fullnote');
    if (full && !note) this.screens.name.q('.actions').insertAdjacentHTML('beforebegin', '<p class="fine fullnote">All 3 Cities have a pelican. Starting replaces the oldest one.</p>');
    if (!full) note?.remove();
    this.swap('title');
  }

  private newJourney(name: string, variant: number, accessory: 'none' | 'band' | 'bandana') {
    let city = this.saves.root.cities.findIndex((c) => !c.journeys.pelican);
    if (city < 0) city = this.saves.root.cities.length < 3 ? this.saves.newCity() : this.saves.root.cities.reduce((a, c) => (c.created < this.saves.root.cities[a].created ? c.id : a), 0);
    this.saves.root.cities[city].created = Date.now();
    this.saves.root.cities[city].journeys.pelican = newPelican(name, variant, accessory);
    this.startJourney(city);
  }

  private startJourney(city: number) {
    this.city = city;
    this.j = this.saves.root.cities[city].journeys.pelican!;
    this.j.earnedToday = 0;
    if (this.j.hour !== undefined) this.d.setHour(this.j.hour);
    this.d.pelican.setLook(this.j.look.variant, this.j.look.accessory);
    this.applyUpgrades();
    const places = buildPlaces(this.d.harbor);
    if (this.j.upgrades.nest >= 2) places.push({ id: 'launch deck', label: 'the launch deck', short: 'Launch deck', pos: new Vector3(24, 3.37, -1) });
    this.jobs?.dispose();
    this.jobs = new Jobs(this.d.scene, places, this.j, {
      say: (t, at, who) => this.hud.say(t, at, who),
      goal: (t, fl) => this.hud.goal(t, fl),
      paid: (b, t, n, tr) => { this.chase.closeUp = 2.5; this.hud.paid(b, t, n, tr); this.refreshHud(); this.story?.poke(); this.save(); },
      toast: (t) => this.hud.toast(t),
      sound: (n) => this.audio.play(n),
      levelUp: (lvl, name) => { if (this.flight.mode === 'flying') this.slow = 1.4; this.hud.banner(name, `Trust level ${lvl}`); this.hud.toast(['', 'Animals start waving you down', 'Regulars come to you. Fares +25%. Rush jobs open with the booking board', 'Favorite! Fares +75%', 'Legend! Fares doubled. The whole city knows you'][lvl - 1]); },
      delivered: (info) => { this.story?.onDelivered(info); this.finale?.onDelivered(info); },
      isNight: () => this.isNight(),
      boardOpen: () => (this.j?.story.c2 ?? 0) >= 4,
      nightMul: () => ((this.j?.upgrades.lamp ?? 0) >= 1 ? 1.75 : 1.25),
      payMul: () => ((this.j?.upgrades.gild ?? 0) >= 1 ? 1.3 : 1),
      tipMul: () => ((this.j?.upgrades.saddle ?? 0) >= 1 ? 1.25 : 1),
      cargo: () => (this.j?.upgrades.harness ?? 0) >= 1,
    });
    this.jobs.start();
    this.story?.dispose();
    const H = this.d.harbor;
    this.story = new Story(this.d.scene, this.j, {
      say: (t, at, who) => this.hud.say(t, at, who),
      goal: (t) => this.hud.goal(t),
      toast: (t) => this.hud.toast(t),
      banner: (a, b) => this.hud.banner(a, b),
      sound: (n) => this.audio.play(n as any),
      reward: (c, tr) => { const j = this.j!; j.coins += c; j.earnedToday += c; j.trust += tr; this.hud.paid(c, 0, '', tr); this.refreshHud(); this.save(); },
      buildBoard: () => { this.village.setBoard(true); this.refreshHud(); this.save(); },
    }, { pierEnd: H.places['main pier end'], tower: H.places['clock tower'], home: this.village.home });
    this.story.towerSolid = () => H.solids.find((x) => x.name === 'clock tower');
    this.story.spawnStoryFlight = (def, from, to) => { this.jobs?.spawnStory(def, from, to); };
    this.story.hasJob = (id) => !!this.jobs?.jobs.some((x) => x.def.id === id && x.state !== 'leaving');
    this.finale?.dispose();
    this.finale = new Finale(this.d.scene, this.j, {
      say: (t, at, who) => this.hud.say(t, at, who),
      goal: (t) => this.hud.goal(t),
      toast: (t) => this.hud.toast(t),
      banner: (a, b) => this.hud.banner(a, b),
      sound: (n) => this.audio.play(n as any),
      reward: (c, tr) => { const j = this.j!; j.coins += c; j.earnedToday += c; j.trust += tr; this.hud.paid(c, 0, '', tr); this.refreshHud(); },
      choose: (title, body, options) => this.choose(title, body, options),
      spawnStoryFlight: (def, from, to) => { this.jobs?.spawnStory(def, from, to); },
      hasJob: (id) => !!this.jobs?.jobs.some((x) => x.def.id === id && x.state !== 'leaving'),
      setHour: (h) => this.d.setHour(h),
      hireGristle: () => {
        const j = this.j!;
        if (j.crew.some((c) => c.id === 'gristle')) return;
        j.crew.push({ id: 'gristle', name: 'Captain Gristle', speed: 5, care: 2, stamina: 4, trait: 'Showoff', wage: 60, happy: 80, route: 'harbour', variant: 0, fresh: true });
        this.hud.toast('Captain Gristle joins your crew (he brought his cap)');
      },
      carryPlans: (on) => { this.plansAboard = on; },
      ending: () => this.startEndingFlyby(),
      market: this.marketPos,
      save: () => this.save(),
    }, H.places, this.village.home);
    this.village.setBoard((this.j.story.c2 ?? 0) >= 4);
    this.cine = -1;
    if (this.j.chapter >= 6 && !this.j.story.endSeen) setTimeout(() => { if (this.state === 'play') this.showEnding(); }, 1500);
    this.village.setBuilds(this.j.builds);
    this.finds?.dispose();
    const spotIds = ['old pier', 'main pier end', 'piling 2', 'piling 3', 'roof -40', 'roof -5', 'roof 7', 'roof 21', 'roof 38', 'fountain', 'bakery roof', 'cafe roof', 'north roof', 'clock tower'];
    this.crewFly?.dispose();
    this.crewFly = new CrewFlyers(this.d.scene, () => this.d.makePelican());
    if ((this.j.upgrades.crewT ?? 0) >= 1) this.crewFly.prewarm(Math.min(3, Math.max(1, this.j.crew.length)));
    this.crewFly.sync(this.j.crew);
    this.trouble = null; this.lastHour = -1; this.crewEarned = 0;
    this.treeCD = {};
    this.finds = new Finds(this.d.scene, () => spotIds.map((id) => this.d.harbor.places[id]).filter(Boolean), this.d.waterH, () => this.flight.pos, (p) => this.d.harbor.solids.some((x) => p.x > x.min.x - 1 && p.x < x.max.x + 1 && p.z > x.min.z - 1 && p.z < x.max.z + 1 && x.min.y < 1.5));
    if (this.j.tutorial >= 99) this.hud.goal('Look for the orange lights: animals who need a ride');
    this.flight.perch(this.d.harbor.perch, Math.PI, this.d.harbor.solids.find((s) => s.name === 'piling 1') ?? null);
    this.chase.snap();
    this.swap(null);
    this.state = 'play';
    this.hud.setVisible(true);
    this.input.setVisible(true);
    this.refreshHud(true);
    this.saves.autosave(city, 'pelican');
    void this.d.compile();
  }

  /** Every saved journey, City by City: pick one to play. */
  private openLoad() {
    this.screens.load ??= listScreen('load', 'Load a journey', () => this.swap('title'));
    const s = this.screens.load;
    const cs = this.saves.root.cities;
    s.q('.body').innerHTML = cs.map((c, i) => {
      const rows: string[] = [];
      const p = c.journeys.pelican, m = c.journeys.mole;
      if (p) rows.push(`<div class="up"><div><b>🪶 ${esc(p.name)}</b><span>Pelican · chapter ${Math.min(p.chapter, 5)}${p.chapter > 5 ? ' (free play)' : ''} · ${p.coins} Coins</span></div><button type="button" class="nocoin" data-c="${i}" data-a="pelican">Play</button></div>`);
      if (m) rows.push(`<div class="up"><div><b>🐾 ${esc(m.name)}</b><span>Mole · chapter ${Math.min(m.chapter, 5)}${m.chapter > 5 ? ' (free play)' : ''} · ${m.coins} Coins</span></div><button type="button" class="nocoin" data-c="${i}" data-a="mole">Play</button></div>`);
      return rows.length ? `<h3>City ${i + 1}</h3>${rows.join('')}` : '';
    }).join('') || '<p class="fine">No journeys saved yet.</p>';
    s.root.onclick = (e) => {
      const b = (e.target as HTMLElement).closest('button[data-c]') as HTMLButtonElement | null;
      if (!b) return;
      this.audio.play('ui');
      const city = Number(b.dataset.c);
      if (b.dataset.a === 'mole') this.startMole(city); else this.startJourney(city);
    };
    this.swap('load');
  }

  // ------------------------------------------------------------------ the mole
  private newMoleJourney(name: string) {
    const cs = this.saves.root.cities, last = this.saves.root.last;
    // join the City you last played if it has no mole yet, else any City without one
    let city = last && cs[last.city] && !cs[last.city].journeys.mole ? last.city : cs.findIndex((c) => !c.journeys.mole);
    if (city < 0) city = cs.length < 3 ? this.saves.newCity() : cs.reduce((a, c) => (c.created < cs[a].created ? c.id : a), 0);
    cs[city].journeys.mole = newMole(name);
    this.startMole(city);
  }

  private startMole(city: number) {
    this.endMole();
    this.city = city;
    this.j = null;
    const mj = this.saves.root.cities[city].journeys.mole!;
    this.flight.body.visible = false;
    this.village.root.visible = false;
    this.biscuit.group.visible = false;
    this.marketBeacon.setAlpha(0);
    this.mole = new MoleGame({
      scene: this.d.scene, camera: this.d.camera, input: this.input, hud: this.hud, audio: this.audio, harbor: this.d.harbor,
      save: () => { void this.save(); },
      setSurface: (v) => this.d.setSurface(v),
      compile: () => this.d.compile(),
      quit: () => { void this.save().then(() => { this.swap(null); this.showTitle(); }); },
    }, mj);
    this.swap(null);
    this.state = 'play';
    this.hud.setVisible(true);
    this.input.setVisible(true);
    this.saves.autosave(city, 'mole');
  }

  private endMole() {
    if (!this.mole) return;
    this.mole.dispose();
    this.mole = null;
    this.input.setPressed('dive', false);
    this.flight.body.visible = true;
    this.village.root.visible = true;
    this.biscuit.group.visible = true;
  }

  private openMoleJournal() {
    const m = this.mole!, j = m.j, st = j.story;
    const step = (t: string, done: boolean) => `<p class="obj${done ? ' done' : ''}">${done ? '✓' : '○'} ${esc(t)}</p>`;
    const vals = Object.entries(j.items).filter(([k, n]) => n > 0 && ITEMS[k]).map(([k, n]) => `${ITEMS[k].icon} ${ITEMS[k].name} ×${n}`).join(', ');
    this.screens.journal.q('.body').innerHTML = `
      <p><b>${esc(j.name)}</b>, a mole of Old Town</p>
      <h3>Chapter ${j.chapter}: ${['Nobody', 'Under the streets', 'Going pro', 'Boss of the underground', 'The deep plan'][j.chapter - 1] ?? 'Free digging'}</h3>
      ${j.chapter === 1 ? step(`Dig 8 metres of tunnel (${Math.min(8, Math.floor(st.dug ?? 0))}/8)`, (st.dug ?? 0) >= 8) + step(`Eat 5 worms (${Math.min(5, st.worms ?? 0)}/5)`, (st.worms ?? 0) >= 5) + step("Sell a find at Biscuit's cellar hatch", !!st.sold)
        : j.chapter === 2 ? step(`Steal 3 things from the market (${Math.min(3, st.stolen ?? 0)}/3)`, (st.stolen ?? 0) >= 3) + step('Break into the old sewer', !!st.sewer) + step('Find the Animal Market', !!st.mkt) + step('Deal with The Duke', !!st.duke)
        : j.chapter === 3 ? step('Dig a pantry', j.upgrades.burrow >= 1) + step(`Store 3 worms (${Math.min(3, st.stored ?? 0)}/3)`, (st.stored ?? 0) >= 3) + step('Hire a digger', j.crew.length > 0) + step("Collect the crew's first haul", (st.hauls ?? 0) >= 1)
        : `<p>${esc(m.goal())}</p>`}
      <p><small>Next: ${esc(m.goal())}</small></p>
      ${j.crew.length ? `<h3>Crew</h3><p><small>${j.crew.map((d) => `${esc(d.name)} (${esc(d.trait)})`).join(', ')}</small></p>` : ''}
      <h3>Your pockets</h3>
      <p><small>${esc(vals || 'Empty')}</small></p>
      <p>${Math.floor(st.dug ?? 0)} m dug · ${st.worms ?? 0} worms eaten · ${j.coins} Coins</p>
      <h3>How to dig</h3>
      <p><small>Hold Dig to tunnel the way your snout points. Drag to steer, up and down too. Loam near the top is quick, clay is slower and gravel slowest. Hold Sense to feel worms (pink) and lost things (gold) through the dirt. Eat worms or you will faint and wake up in your nest, a few finds lighter.</small></p>`;
    this.swap('journal');
  }

  private openMoleUpgrades() {
    this.mole!.renderUpgrades(this.screens.upgrades, () => this.save());
    this.swap('upgrades');
  }

  pause() {
    if (this.state !== 'play') return;
    if (this.mole?.menuOpen) this.mole.closeSell();
    if (this.cine >= 0) return;
    this.state = 'paused';
    this.input.setVisible(false);
    this.swap('pause');
  }

  resume() {
    this.input.clearQueued();
    this.state = 'play';
    this.swap(null);
    this.input.setVisible(true);
  }

  async save() {
    let ok = true;
    if (this.mole) { this.mole.snapshot(); ok = await this.saves.autosave(this.city, 'mole'); }
    else if (this.j) { this.j.hour = this.d.getHour(); ok = await this.saves.autosave(this.city, 'pelican'); }
    else return;
    if (!ok) this.hud.toast("Couldn't save: storage is full or blocked");
  }

  // ------------------------------------------------------------------ upgrades / journal / settings / market
  private applyUpgrades() {
    const u = this.j!.upgrades;
    this.flight.stats.climb = 1 + u.wings * 0.15;
    this.flight.stats.speed = 1 + u.wings * 0.05;
    this.flight.staminaMax = 100 + u.lungs * 25;
    this.flight.stats.stamina = 1 + u.lungs * 0.1;
    this.flight.stamina = Math.min(this.flight.stamina, this.flight.staminaMax);
    this.village.setTier(u.nest);
  }

  /** Night by the sky clock: the environment's hour is read through the camera layer hook. */
  isNight() { const h = this.d.getHour(); return h < 5.6 || h > 20; }

  private fishCap() { return [2, 4, 6][this.j!.upgrades.pouch]; }

  private openUpgrades() {
    const s = this.screens.upgrades;
    const render = () => {
      const j = this.j!;
      const tabs = TRACKS.map((tr, i) => {
        const n = nextTier(j, tr), dot = n < 5 && canBuy(j, tr, n);
        return `<button type="button" data-tab="${i}" class="${i === this.upTab ? 'on' : ''}">${tr.icon} ${tr.name}${dot ? '<b class="dot"></b>' : ''}</button>`;
      }).join('');
      const tr = TRACKS[this.upTab], n = nextTier(j, tr);
      const rows = tr.tiers.map((t, i) => {
        const have = owned(j, t), why = have ? null : blocker(j, tr, i);
        const mats = have ? "" : Object.entries(t.mats ?? {}).map(([k, v]) => `${ITEMS[k].icon} ${Math.min(count(j.items, k), v)}/${v} ${ITEMS[k].name.toLowerCase()}`).join(' · ');
        const right = have ? '<em>Owned</em>' : why ? `<em class="lock">🔒 ${esc(why)}</em>` : `<button type="button" data-tier="${i}" ${j.coins < t.cost ? 'disabled' : ''}>${t.cost}</button>`;
        return `<div class="up tier${have ? ' have' : ''}${i === n ? ' next' : ''}"><div><b><small>${i + 1}</small> ${esc(t.name)}</b><span>${esc(t.what)}</span>${mats ? `<i>${mats}</i>` : ''}</div>${right}</div>`;
      }).join('');
      s.q('.body').innerHTML = `<p class="coins">You have <b>${j.coins}</b> Coins · trust ${TRUST_LEVELS[trustLevel(j.trust) - 1].name}</p><div class="tabs">${tabs}</div>${rows}
        <p class="fine">Each tier needs the trust level of its number. Home tiers 4 and 5 also need materials.</p>`;
    };
    s.root.onclick = (e) => {
      const el = e.target as HTMLElement;
      const tab = el.closest('button[data-tab]') as HTMLButtonElement | null;
      if (tab) { this.upTab = Number(tab.dataset.tab); this.audio.play('ui'); render(); return; }
      const b = el.closest('button[data-tier]') as HTMLButtonElement | null;
      if (!b || !this.j) return;
      const j = this.j, tr = TRACKS[this.upTab], i = Number(b.dataset.tier), t = tr.tiers[i];
      if (!canBuy(j, tr, i)) return;
      j.coins -= t.cost;
      for (const [k, v] of Object.entries(t.mats ?? {})) add(j.items, k, -v);
      for (const [k, v] of Object.entries(t.sets)) (j.upgrades as any)[k] = Math.max((j.upgrades as any)[k] ?? 0, v as number);
      this.applyUpgrades();
      this.story?.poke();
      this.audio.play('levelup');
      this.hud.banner(t.name, `${tr.name} · tier ${i + 1}`);
      if (tr.id === 'crew' && i === 0) this.crewFly?.prewarm(1);
      this.refreshHud();
      this.save();
      render();
    };
    render();
    this.swap('upgrades');
  }

  /** A one-question choice screen for story decisions. */
  private choose(title: string, body: string, options: Array<{ label: string; disabled?: boolean }>): Promise<number> {
    this.screens.choice ??= listScreen('choice', '', () => {});
    const s = this.screens.choice;
    s.q('h2').textContent = title;
    (s.q('[data-a="back"]') as HTMLElement).style.display = 'none';
    s.q('.body').innerHTML = `<p>${esc(body)}</p>` + options.map((o, i) => `<button type="button" class="primary" data-c="${i}" ${o.disabled ? 'disabled' : ''}>${esc(o.label)}</button>`).join('');
    this.state = 'menu';
    this.input.setVisible(false);
    this.swap('choice');
    return new Promise((res) => {
      s.root.onclick = (e) => {
        const b = (e.target as HTMLElement).closest('button[data-c]') as HTMLButtonElement | null;
        if (!b || b.disabled) return;
        this.audio.play('ui');
        this.closeMarket();
        res(Number(b.dataset.c));
      };
    });
  }

  /** After the plans sink: dawn breaks, the regulars cheer on the pier, the crew fly past; then the card. */
  private startEndingFlyby() {
    if (this.cine >= 0 || !this.j) return;
    this.cine = 0;
    this.d.setHour(6.4);
    const P = this.d.harbor.places['main pier end'];
    (['mouse', 'hedgehog', 'frog', 'squirrel'] as const).forEach((k, i) => {
      const c = makeCritter(k);
      c.group.scale.setScalar(1.35);
      c.group.position.copy(P).add(new Vector3(-1.2 + i * 0.8, 0, 0.6 + (i % 2) * 0.5));
      c.group.rotation.y = Math.PI;
      this.d.scene.add(c.group);
      this.cineCrowd.push(c);
    });
    this.input.setVisible(false);
    this.hud.setVisible(false);
  }

  private updateFlyby(dt: number) {
    this.cine += dt;
    const P = this.d.harbor.places['main pier end'], cam = this.d.camera, t = this.cine;
    // a slow rising arc around the pier end, out toward the open water and the morning sun
    const a = 2.6 + t * 0.16, r = 9 + t * 1.6, h = 2.5 + t * 1.3;
    cam.position.set(P.x + Math.sin(a) * r, P.y + h, P.z + Math.cos(a) * r);
    cam.lookAt(P.x, P.y + 1.2 + t * 0.4, P.z);
    for (const c of this.cineCrowd) c.anim(t * 1.3 + c.group.position.x, 1);
    this.crewFly?.update(dt, this.j!.crew);
    if (t > 9) {
      for (const c of this.cineCrowd) this.d.scene.remove(c.group);
      this.cineCrowd = [];
      this.cine = -1;
      this.hud.setVisible(true);
      this.chase.snap();
      this.showEnding();
    }
  }

  /** The pelican's own ending: a short epilogue card, then free play. */
  private showEnding() {
    const j = this.j!;
    j.story.endSeen = 1;
    this.save();
    this.screens.ending ??= listScreen('ending', 'Pelican Air', () => this.closeMarket());
    const s = this.screens.ending;
    s.q('[data-a="back"]').textContent = 'Keep flying';
    s.q('.body').innerHTML = `
      <p class="owner">The plans sank somewhere past the moored boats. By morning nobody at Greyline could remember what the harbour mall was supposed to look like, and nobody wanted to draw it again.</p>
      <p>The old pier stays. The market stays. Doris's forty cousins stay, loudly.</p>
      <p>And every morning the sky over the harbour fills with pelicans in Pelican Air caps, flown by a crew that started with one bird begging for rides.</p>
      <h3>${esc(j.name)}'s story</h3>
      <p class="fine">${j.deliveries} passenger${j.deliveries === 1 ? '' : 's'} flown · ${j.crew.length} crew · trust ${TRUST_LEVELS[trustLevel(j.trust) - 1].name} · ${Math.round(j.playtime / 60)} minutes in the air</p>
      <p class="fine">The mole and the dog have their own stories still to come. Free play continues: max every upgrade, grow the crew and find every Treasure.</p>`;
    this.state = 'menu';
    this.input.setVisible(false);
    this.swap('ending');
  }

  // ------------------------------------------------------------------ crew
  private crewCandidates() {
    const j = this.j!, day = j.story.crewDay ?? 0;
    j.story.seed ??= 1 + Math.floor(Math.random() * 9000);
    return [0, 1, 2].map((i) => candidate(j.story.seed * 31 + day * 7 + i + 1)).filter((c, i, a) => !j.crew.some((x) => x.id === c.id || x.name === c.name) && a.findIndex((y) => y.name === c.name) === i);
  }
  private openCrew() {
    const s = this.screens.crew;
    const render = () => {
      const j = this.j!, cap = crewCap(j), tier = j.upgrades.crewT ?? 0;
      const routes = ROUTES.filter((r) => j.chapter >= r.minChapter);
      const hour = this.d.getHour();
      const member = (c: typeof j.crew[0]) => {
        const rt = ROUTES.find((r) => r.id === c.route);
        return `<div class="crewc"><div class="top"><b>${esc(c.name)}</b><span class="mood">${c.happy > 66 ? '😊' : c.happy > 33 ? '😐' : '😠'} ${Math.round(c.happy)}</span></div>
          <div class="stats"><small>Speed</small><span>${stars(c.speed)}</span><small>Care</small><span>${stars(c.care)}</span><small>Stamina</small><span>${stars(c.stamina)}</span></div>
          <small><b>${esc(c.trait)}</b>: ${esc(TRAITS[c.trait])} · wage ${c.wage}/day</small>
          <div class="seg">${['', ...routes.map((r) => r.id)].map((id) => `<button type="button" data-route="${c.id}:${id}" class="${c.route === id ? 'on' : ''}" ${id && !routeOk(c, id, tier) ? 'disabled' : ''}>${id ? ROUTES.find((r) => r.id === id)!.name : 'Rest'}</button>`).join('')}</div>
          <small>${rt ? `Earning about ${Math.round(hourly(c, tier, hour))} Coins an hour` : 'Resting at the village'}</small>
          <button type="button" class="ghost" data-fire="${c.id}">Let go</button></div>`;
      };
      const cands = this.crewCandidates();
      s.q('.body').innerHTML = `
        <p class="owner">Pelicans looking for work pin their names on Mags's board. Crew fly routes and earn while you fly. Wages are paid at dawn: pay late and they sulk, then quit.</p>
        <p class="fine">Crew ${j.crew.length}/${cap}${cap < 12 ? ' · more room with Home upgrades' : ''}. Old Town needs 2★ stamina, Downtown 3★. Long routes pay more but tire pilots out.</p>
        ${j.crew.map(member).join('') || '<p class="fine">No crew yet.</p>'}
        <h3>Looking for work</h3>
        ${cands.map((c) => `<div class="up"><div><b>${esc(c.name)}</b><span>Spd ${c.speed} · Care ${c.care} · Sta ${c.stamina} · ${esc(c.trait)}</span><span>Wage ${c.wage}/day · sign-on ${c.wage * 2}</span></div><button type="button" data-hire="${c.id}" ${j.crew.length >= cap || j.coins < c.wage * 2 ? 'disabled' : ''}>${c.wage * 2}</button></div>`).join('') || '<p class="fine">Nobody new today. Check again tomorrow.</p>'}`;
    };
    s.root.onclick = (e) => {
      const el = e.target as HTMLElement, j = this.j!;
      const h = el.closest('button[data-hire]') as HTMLButtonElement | null;
      if (h) {
        const c = this.crewCandidates().find((x) => x.id === h.dataset.hire);
        if (!c || j.crew.length >= crewCap(j) || j.coins < c.wage * 2) return;
        j.coins -= c.wage * 2;
        c.route = 'harbour';
        c.fresh = true;
        j.crew.push(c);
        this.hud.toast(`${c.name} joins Pelican Air!`);
        this.audio.play('levelup');
        void this.save();
      }
      const r = el.closest('button[data-route]') as HTMLButtonElement | null;
      if (r) { const [id, rt] = r.dataset.route!.split(':'); const c = j.crew.find((x) => x.id === id); if (c && (!rt || routeOk(c, rt, j.upgrades.crewT ?? 0))) c.route = rt; this.audio.play('ui'); }
      const f = el.closest('button[data-fire]') as HTMLButtonElement | null;
      // letting a pilot go takes two taps
      if (f && f.dataset.armed !== '1') { f.dataset.armed = '1'; f.textContent = 'Tap again to let go'; return; }
      if (f) { j.crew = j.crew.filter((x) => x.id !== f.dataset.fire); if (this.trouble?.crew === f.dataset.fire) this.trouble = null; }
      if (h || r || f) { this.crewFly?.sync(j.crew); this.refreshHud(); this.save(); render(); }
    };
    render();
    this.state = 'menu';
    this.input.setVisible(false);
    this.swap('crew');
  }

  /** Once per game hour: crew earnings; at dawn wages; now and then, trouble.
   *  Catches up on every hour that passed (menus keep the clock running). */
  private crewTick() {
    const j = this.j!, h = Math.floor(this.d.getHour());
    if (this.lastHour < 0) { this.lastHour = h; return; }
    if (h === this.lastHour) return;
    const steps = Math.min(24, (h - this.lastHour + 24) % 24);
    for (let k = 1; k <= steps; k++) this.crewHour((this.lastHour + k) % 24, k === steps);
    this.lastHour = h;
    if (this.trouble && !j.crew.some((c) => c.id === this.trouble!.crew)) this.trouble = null;
    this.refreshHud();
    this.save();
  }

  private crewHour(h: number, last: boolean) {
    const j = this.j!, tier = j.upgrades.crewT ?? 0;
    for (const c of j.crew) {
      const e = hourly(c, tier, h) * (this.finale?.sabotageMul() ?? 1);
      if (e > 0) { j.coins += Math.round(e); j.earnedToday += Math.round(e); this.crewEarned += Math.round(e); }
      if (c.route) c.happy = Math.max(1, Math.min(100, c.happy + routeMood(c.route)));
    }
    if (h === 6) {
      // payday: crew are paid in hiring order until the money runs out
      j.story.crewDay = (j.story.crewDay ?? 0) + 1;
      if (j.crew.length) {
        let paid = 0, short = 0;
        for (const c of j.crew) {
          if (c.fresh) { c.fresh = false; continue; } // hired since the last dawn: the sign-on fee covers it
          if (j.coins >= c.wage) { j.coins -= c.wage; paid += c.wage; c.happy = Math.min(100, c.happy + 8); }
          else { c.happy -= 30; short++; }
          if (c.trait === 'Hungry') { if (j.fish > 0) { j.fish--; c.happy = Math.min(100, c.happy + 6); } else c.happy -= 6; }
        }
        this.hud.toast(short ? `Payday: ${short} of your crew went unpaid. They're grumbling` : `Payday: ${paid} Coins in wages. Crew earned ${this.crewEarned} since yesterday`);
        this.crewEarned = 0;
        const quit = j.crew.filter((c) => c.happy <= 0);
        if (quit.length) { j.crew = j.crew.filter((c) => c.happy > 0); this.hud.banner(`${quit.map((c) => c.name).join(' and ')} quit`, 'Unpaid wages'); this.crewFly?.sync(j.crew); }
      }
    }
    if (this.trouble && h === this.trouble.until % 24) {
      const c = j.crew.find((x) => x.id === this.trouble!.crew);
      if (c) { c.happy = Math.max(0, c.happy - 30); this.hud.toast(`Nobody came for ${c.name}. They're upset`); }
      this.trouble = null;
    }
    // trouble: a rescue mini-mission. Longer routes are riskier; Steady pilots never need rescuing
    const flying = j.crew.filter((c) => c.route && c.trait !== 'Steady');
    if (last && !this.trouble && flying.length) {
      const c = flying[Math.floor(Math.random() * flying.length)];
      const risk = (c.route === 'downtown' ? 0.16 : c.route === 'oldtown' ? 0.11 : 0.07) * (tier >= 3 ? 0.5 : 1);
      const T = TROUBLES[Math.floor(Math.random() * TROUBLES.length)];
      if (Math.random() < risk && this.d.harbor.places[T.place]) {
        this.trouble = { crew: c.id, place: T.place, text: T.text(c.name), until: h + 3 };
        this.hud.banner('Crew in trouble', T.text(c.name));
        this.audio.play('scared');
      }
    }
  }

  /** Perch at the trouble spot to sort it out. */
  private checkTrouble() {
    const tr = this.trouble, j = this.j!;
    if (!tr || this.flight.mode !== 'perched') return;
    const p = this.d.harbor.places[tr.place];
    if (!p || Math.hypot(this.flight.pos.x - p.x, this.flight.pos.z - p.z) > 7 || Math.abs(this.flight.pos.y - p.y) > 3) return;
    const c = j.crew.find((x) => x.id === tr.crew);
    const T = TROUBLES.find((x) => x.place === tr.place);
    this.trouble = null;
    if (!c) return;
    c.happy = Math.min(100, c.happy + 20);
    j.coins += 25; j.trust += 2;
    this.hud.banner(`${c.name} is grateful`, T?.fix ?? 'Sorted');
    this.hud.paid(25, 0, '', 2);
    this.audio.play('cheer');
    this.refreshHud();
    this.save();
  }

  private openJournal() {
    const j = this.j!, lvl = trustLevel(j.trust);
    const regs = [['pip', 'Pip', 'A brave little mouse. Commutes to the Marigold.'], ['pennywhistle', 'Mrs. Pennywhistle', 'Elderly hedgehog. Likes it gentle. Tips in cookies.'], ['doris', 'Doris', 'A bullfrog with a stall at the fish market.'], ['clementine', 'Clementine', 'Squirrel barista at the Harbour Light Café in Old Town. Loves a swoop.']];
    const ch = CHAPTERS[Math.min(j.chapter, CHAPTERS.length) - 1];
    const objs = (j.chapter >= 4 ? this.finale?.objectives() : this.story?.objectives()) ?? [];
    this.screens.journal.q('.body').innerHTML = `
      <p><b>${esc(j.name)}</b>, founder of Pelican Air</p>
      <h3>Chapter ${ch.n}: ${ch.title}</h3>
      <p><small>${ch.sub}</small></p>
      ${objs.map(([t, done]) => `<p class="obj${done ? ' done' : ''}">${done ? '✓' : '○'} ${esc(t)}</p>`).join('')}
      <h3>Your stash</h3>
      <p><small>${esc(this.invLine(false) || 'No valuables yet')}<br>${esc(this.invLine(true) || 'No materials yet')}</small></p>
      <h3>Pelican Air</h3>
      <p>Trust ${lvl}: ${TRUST_LEVELS[lvl - 1].name} (${j.trust} points${lvl < TRUST_LEVELS.length ? `, next level at ${TRUST_LEVELS[lvl].at}` : ''})</p>
      <p>${j.deliveries} passengers delivered · ${j.fish} fish in your pouch</p>
      ${j.crew.length ? `<h3>Crew</h3>${j.crew.map((c) => `<p><b>${esc(c.name)}</b> · ${c.route ? ROUTES.find((r) => r.id === c.route)?.name : 'resting'} · mood ${Math.round(c.happy)}</p>`).join('')}` : ''}
      <h3>Regulars</h3>
      ${regs.map(([id, n, d]) => j.regulars[id]?.met ? `<p><b>${n}</b> · ${j.regulars[id].rides} rides<br><small>${d}</small></p>` : `<p class="dim">??? · not met yet</p>`).join('')}
      <h3>How to fly</h3>
      <p><small>Hold Flap to climb, let go to glide. Stick to steer and pitch. Dive to tuck your wings and drop: dive into a fish shoal to catch a fish. Land on anything flat by slowing down and gliding gently onto it.</small></p>`;
    this.swap('journal');
  }

  private openSettings() {
    const s = this.screens.settings;
    const q = this.d.getQuality();
    const opts: Array<[string, QualitySetting]> = [['Auto', 'auto'], ['Low', 'low'], ['Med', 'medium'], ['High', 'high'], ['Ultra', 'ultra']];
    s.q('.body').innerHTML = `
      <div class="row2"><span>Graphics</span><div class="seg" data-k="q">${opts.map(([l, v]) => `<button type="button" data-v="${v}" aria-pressed="${v === q}">${l}</button>`).join('')}</div></div>
      <div class="row2"><span>Volume</span><input type="range" min="0" max="1" step="0.05" value="${this.audio.volume}" aria-label="Volume"></div>
      <div class="row2"><span>Guide lights</span><div class="seg" data-k="g"><button type="button" data-v="1" aria-pressed="${this.jobs?.guidance ?? true}">On</button><button type="button" data-v="0" aria-pressed="${!(this.jobs?.guidance ?? true)}">Off</button></div></div>
      <div class="row2"><span>Save file</span><div class="seg"><button type="button" data-a="export">Export</button><button type="button" data-a="import">Import</button></div></div>
      <p class="fine">Saves stay on this device. Export to back up or move to another device.</p>`;
    s.root.onclick = async (e) => {
      const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
      if (!b) return;
      const k = b.parentElement?.dataset.k;
      if (k) b.parentElement!.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      if (k === 'q') this.d.setQuality(b.dataset.v as QualitySetting);
      if (k === 'g' && this.jobs) this.jobs.guidance = b.dataset.v === '1';
      if (b.dataset.a === 'export') {
        const blob = new Blob([this.saves.exportJSON()], { type: 'application/json' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'animal-city-save.json'; a.click();
      }
      if (b.dataset.a === 'import') {
        const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'application/json,.json';
        inp.onchange = async () => {
          const f = inp.files?.[0]; if (!f) return;
          let text = '';
          try { text = await f.text(); const d = JSON.parse(text); if (d?.version !== 1 || !Array.isArray(d.cities)) throw 0; } catch { this.hud.toast('That file is not an Animal City save'); return; }
          if (!confirm('Replace every City on this device with this save? (The current one is kept as a backup.)')) return;
          try { await this.saves.importJSON(text); this.hud.toast('Save imported'); this.swap(null); this.showTitle(); } catch { this.hud.toast('That file is not an Animal City save'); }
        };
        inp.click();
      }
    };
    s.q<HTMLInputElement>('input[type=range]').oninput = (e) => this.audio.setVolume(Number((e.target as HTMLInputElement).value));
    this.swap('settings');
  }

  private wantsToday() {
    const day = Math.floor(Date.now() / 86400000);
    return 1 + ((day * 7919) % 5) * 0.1; // fish bonus 1.0..1.4, changes daily
  }

  private closeMarket() {
    this.save();
    this.swap(null);
    this.state = 'play';
    this.input.setVisible(true);
  }

  private openMarket() {
    const s = this.screens.market;
    const render = () => {
      const j = this.j!, bonus = this.wantsToday(), price = Math.round(6 * bonus);
      s.q('.body').innerHTML = `
        <p class="owner"><b>Mags the crow</b> runs this stall behind the fish market. Shiny things, fresh fish, no questions.</p>
        <div class="wants"><small>Wants today</small><span>Fresh fish · ${Math.round((bonus - 1) * 100) ? `+${Math.round((bonus - 1) * 100)}%` : 'normal price'}</span></div>
        <div class="trade"><div><small>You give</small><b>${j.fish} fish</b></div><div>→</div><div><small>You get</small><b>${j.fish * price} Coins</b></div></div>
        <button type="button" class="primary" data-a="sell" ${j.fish ? '' : 'disabled'}>Sell all fish</button>
        <p class="fine">Catch fish by diving into a shoal (look for jumping fish).</p>
        <h3>Trades</h3>
        ${this.tradeRow('rope', 'Mags: 3 caps or buttons → 1 rope', this.junkCount() >= 3)}
        ${this.tradeRow('glass', 'Mags: 1 earring or earbud → 1 sea glass', count(j.items, 'earring') + count(j.items, 'earbud') >= 1)}
        ${this.tradeRow('planks', "Doris: 2 fish → 3 planks (her cousin's a beaver)", j.fish >= 2)}
        <p class="fine">You have ${this.invLine(true) || 'no materials yet'}.</p>
        ${(j.upgrades.crewT ?? 0) >= 1 ? `<button type="button" class="primary" data-a="crew">Crew notice board (${j.crew.length}/${crewCap(j)})</button>` : ''}`;
    };
    s.root.onclick = (e) => {
      if ((e.target as HTMLElement).closest('button[data-a="crew"]')) { this.openCrew(); return; }
      const tb = (e.target as HTMLElement).closest('button[data-t]') as HTMLButtonElement | null;
      if (tb && this.j) { this.trade(tb.dataset.t!); render(); return; }
      const b = (e.target as HTMLElement).closest('button[data-a="sell"]');
      if (!b || !this.j?.fish) return;
      const price = Math.round(6 * this.wantsToday());
      const got = this.j.fish * price;
      this.j.coins += got; this.j.earnedToday += got; this.j.fish = 0;
      this.d.pelican.carry = this.jobs?.current ? 0.45 : 0;
      this.audio.play('coin');
      this.refreshHud();
      this.save();
      render();
    };
    render();
    this.state = 'menu';
    this.input.setVisible(false);
    this.swap('market');
  }

  private junkCount() { const j = this.j!; return count(j.items, 'cap') + count(j.items, 'button'); }
  private tradeRow(id: string, text: string, ok: boolean) {
    return `<div class="up"><div><b>${ITEMS[id].icon} ${ITEMS[id].name}</b><span>${esc(text)}</span></div><button type="button" data-t="${id}" ${ok ? '' : 'disabled'}>Trade</button></div>`;
  }
  private trade(id: string) {
    const j = this.j!;
    if (id === 'rope' && this.junkCount() >= 3) {
      let n = 3;
      for (const k of ['cap', 'button']) { const take = Math.min(n, count(j.items, k)); add(j.items, k, -take); n -= take; }
      add(j.items, 'rope', 1);
    } else if (id === 'glass') {
      const k = count(j.items, 'earring') ? 'earring' : count(j.items, 'earbud') ? 'earbud' : null;
      if (!k) return;
      add(j.items, k, -1); add(j.items, 'glass', 1);
    } else if (id === 'planks' && j.fish >= 2) {
      j.fish -= 2; add(j.items, 'planks', 3);
    } else return;
    this.audio.play('coin');
    this.refreshHud();
    this.hud.toast(`+ ${ITEMS[id].name}`);
    void this.save();
  }
  /** "3 rope, 2 glass" style summary of materials (or valuables). */
  private invLine(materials: boolean) {
    const j = this.j!;
    return Object.values(ITEMS).filter((d) => (d.kind === 'material') === materials && count(j.items, d.id) > 0).map((d) => `${count(j.items, d.id)} ${d.name.toLowerCase()}`).join(', ');
  }

  /** Biscuit pays by reputation: she lowballs strangers and pays full price to friends. */
  private biscuitRate() { return 0.6 + 0.4 * Math.min(100, this.j!.story.biscuit ?? 0) / 100; }
  private openPawn() {
    const s = this.screens.pawn;
    const render = () => {
      const j = this.j!, rate = this.biscuitRate();
      const order = ORDERS[(j.story.order ?? 0) % ORDERS.length];
      const vals = Object.values(ITEMS).filter((d) => d.kind === 'valuable').sort((a, b) => (b.id === order ? 1 : 0) - (a.id === order ? 1 : 0));
      s.q('.body').innerHTML = `
        <p class="owner"><b>Biscuit</b>, an old tabby, runs a quiet counter in the back of Kessler's pawn shop. The owner thinks he's a genius buyer.</p>
        <div class="wants"><small>Special order</small><span>${ITEMS[order].icon} ${ITEMS[order].name}: pays ×1.5</span></div>
        <p class="fine">Reputation with Biscuit: ${Math.round(j.story.biscuit ?? 0)}/100 · she pays ${Math.round(rate * 100)}% of value</p>
        ${vals.map((d) => {
          const n = count(j.items, d.id), price = Math.round(d.price * rate * (d.id === order ? 1.5 : 1));
          return `<div class="up"><div><b>${d.icon} ${d.name}</b><span>${d.rarity} · you have ${n}</span></div><button type="button" data-s="${d.id}" ${n ? '' : 'disabled'}>${price}</button></div>`;
        }).join('')}
        <p class="fine">Shiny things glint on rooftops, piers and in the water. Fly close to scoop them up.</p>`;
    };
    s.root.onclick = (e) => {
      const b = (e.target as HTMLElement).closest('button[data-s]') as HTMLButtonElement | null;
      if (!b || !this.j) return;
      const j = this.j, id = b.dataset.s!, d = ITEMS[id];
      if (!count(j.items, id)) return;
      const order = ORDERS[(j.story.order ?? 0) % ORDERS.length];
      const price = Math.round(d.price * this.biscuitRate() * (id === order ? 1.5 : 1));
      add(j.items, id, -1);
      j.coins += price; j.earnedToday += price;
      j.story.biscuit = Math.min(100, (j.story.biscuit ?? 0) + (d.rarity === 'Common' ? 2 : d.rarity === 'Uncommon' ? 5 : 12));
      if (id === order) { j.story.order = ((j.story.order ?? 0) + 1) % ORDERS.length; this.hud.toast('Special order filled. Biscuit purrs.'); }
      this.audio.play('coin');
      this.refreshHud();
      void this.save();
      render();
    };
    render();
    this.state = 'menu';
    this.input.setVisible(false);
    this.swap('pawn');
  }

  private openBuild() {
    const s = this.screens.build;
    const render = () => {
      const j = this.j!;
      s.q('.body').innerHTML = `<p class="fine">You have ${this.invLine(true) || 'no materials yet'}.</p>` + BUILDS.map((b) => {
        const done = (j.builds[b.id] ?? 0) >= 1;
        const missing = Object.entries(b.needs).filter(([k, n]) => count(j.items, k) < n);
        const needs = Object.entries(b.needs).map(([k, n]) => `${ITEMS[k].icon} ${Math.min(count(j.items, k), n)}/${n} ${ITEMS[k].name.toLowerCase()}`).join(' · ');
        return `<div class="up"><div><b>${b.name}</b><span>${esc(b.what)}</span><i>${needs}</i>${!done && missing.length ? `<small class="where">${missing.map(([k]) => esc(WHERE[k])).join('<br>')}</small>` : ''}</div>
          ${done ? '<em>Built</em>' : `<button type="button" data-b="${b.id}" ${missing.length ? 'disabled' : ''}>Build</button>`}</div>`;
      }).join('');
    };
    s.root.onclick = (e) => {
      const bt = (e.target as HTMLElement).closest('button[data-b]') as HTMLButtonElement | null;
      if (!bt || !this.j) return;
      const j = this.j, b = BUILDS.find((x) => x.id === bt.dataset.b)!;
      if (j.builds[b.id] || Object.entries(b.needs).some(([k, n]) => count(j.items, k) < n)) return;
      for (const [k, n] of Object.entries(b.needs)) add(j.items, k, -n);
      j.builds[b.id] = 1;
      this.village.setBuilds(j.builds);
      this.audio.play('levelup');
      this.hud.banner(b.name, 'Built at the village');
      void this.save();
      render();
    };
    render();
    this.state = 'menu';
    this.input.setVisible(false);
    this.swap('build');
  }

  /** Passenger target, or with the lookout built and nobody aboard, a nearer shiny find. */
  private compassJobOrFind(carrying: boolean) {
    const t = this.jobs?.target() ?? null;
    if (carrying || !((this.j!.builds.lookout ?? 0) >= 1)) return t;
    const f = this.finds?.nearest(this.flight.pos);
    if (!f) return t;
    if (t && t.pos.distanceToSquared(this.flight.pos) < f.distanceToSquared(this.flight.pos)) return t;
    return { pos: f, label: 'Shiny' };
  }

  private refreshHud(instant = false) {
    const j = this.j!;
    document.querySelector('.hud-menu')?.classList.toggle('has-new', anyAffordable(j));
    this.hud.setCoins(j.coins, j.earnedToday, instant);
    const lvl = trustLevel(j.trust);
    this.hud.setTrust(j.trust, lvl, TRUST_LEVELS[lvl - 1].name, lvl < TRUST_LEVELS.length ? TRUST_LEVELS[lvl].at : null, TRUST_LEVELS[lvl - 1].at);
  }

  // ------------------------------------------------------------------ events
  private onLand(where: any, q: 'soft' | 'ok' | 'hard') {
    this.audio.play(where === 'water' ? 'splash' : 'land');
    if (q === 'hard') { this.shake = 0.25; this.jobs?.bump(this.flight, 5); }
    if (q === 'soft' && this.jobs?.current) this.hud.toast('Smooth landing');
    if (where !== 'water' && this.j && this.j.upgrades.nest >= 3 && this.village.isHome(this.flight.pos)) {
      this.flight.stamina = this.flight.staminaMax;
      this.hud.toast('Smokehouse snack: stamina full');
    }
  }

  private onPlunge(sp: number) {
    this.audio.play('splash');
    this.shake = 0.2;
    if (!this.j) return;
    if (this.jobs?.current) { this.jobs.splash(this.flight); return; }
    if (this.fish.catchAt(this.flight.pos)) {
      if (this.j.fish < this.fishCap()) {
        this.j.fish = Math.min(this.fishCap(), this.j.fish + ((this.j.upgrades.goggles ?? 0) >= 1 ? 2 : 1));
        this.d.pelican.carry = 0.6;
        this.hud.toast(`Caught a fish! (${this.j.fish}/${this.fishCap()})`);
        this.audio.play('pickup');
        if (this.j.fish === 1 && this.j.deliveries < 3) setTimeout(() => this.hud.toast('Eat it for stamina, or sell it at the fish market'), 1800);
      } else this.hud.toast('Pouch full. Sell your fish at the market');
    } else if (sp > 12) this.hud.toast('Nothing here. Dive where the fish are jumping');
  }

  // ------------------------------------------------------------------ frame
  update(dt: number, t: number) {
    const cam = this.d.camera;
    this.fish.update(dt, this.d.waterH);
    if (this.state === 'title' || this.state === 'menu' && !this.j) {
      // slow cinematic orbit around the perch while the menus are up
      this.titleT += dt;
      this.flight.update(dt, { steerX: 0, steerY: 0, flap: false, dive: false, action: false, pause: false, usingTouch: false });
      const c = this.d.harbor.perch;
      // opening move: from high over the harbour down to the pelican on its piling
      const k = MathUtils.smoothstep(this.titleT, 0, 7);
      const a = 2.4 + this.titleT * 0.04 - (1 - k) * 0.9;
      const r = MathUtils.lerp(34, 5.5, k), h = MathUtils.lerp(16, 1.2, k);
      cam.position.set(c.x + Math.sin(a) * r, c.y + h + Math.sin(this.titleT * 0.2) * 0.3, c.z + Math.cos(a) * r);
      cam.lookAt(c.x, c.y - 0.2, c.z);
      if (Math.abs(cam.fov - 50) > 0.1) { cam.fov = 50; cam.updateProjectionMatrix(); }
      return;
    }
    if (this.state === 'paused' && this.input.takePause() && this.screens.pause.open) { this.resume(); return; }
    if (this.state === 'menu' && this.j && this.input.takePause() && this.screens.market.open) { this.closeMarket(); return; }
    if (this.state !== 'play') return;
    if (this.mole) {
      if (this.mole.menuOpen) { this.mole.idle(dt); return; }
      this.input.update();
      if (this.input.state.pause) { this.pause(); return; }
      this.input.setAction(this.mole.update(dt));
      return;
    }
    if (this.cine >= 0) { this.updateFlyby(dt); return; }
    if (this.slow > 0) { this.slow -= dt; dt *= 0.3; }
    const inp = this.input;
    if (this.jobs) this.jobs.touch = inp.state.usingTouch;
    inp.update();
    if (inp.state.pause) { this.pause(); return; }
    this.flight.update(dt, inp.state);
    this.d.pelican.carry = this.jobs?.current || this.plansAboard ? 0.45 : this.j && this.j.fish > 0 ? Math.min(0.7, 0.3 + this.j.fish * 0.07) : 0;
    const carrying = !!this.jobs?.current;
    const quiet = !!this.story?.wantsQuiet(this.flight, carrying) || !!this.finale?.wantsQuiet();
    if (this.jobs) this.jobs.quiet = quiet;
    // one-off story moments (talk, race, build) take the action button over passengers
    const sLabel = (this.story ? this.story.update(dt, this.flight, inp.state.action, carrying) : null) ?? (this.finale ? this.finale.update(dt, this.flight, inp.state.action, carrying) : null);
    let label = this.jobs ? this.jobs.update(dt, this.flight, inp.state.action && !sLabel) : null;
    const j = this.j!;
    if (sLabel) label = sLabel;
    const sGoal = this.story?.goal(carrying) ?? this.finale?.goal(carrying) ?? null;
    // the story goal shares the line with passenger hints: always when quiet, else every third 6 s slot
    if (sGoal && (quiet || !this.jobs?.waiting().length || Math.floor(j.playtime / 6) % 3 === 0)) this.hud.goal(sGoal);
    if (!j.story.oldtown && !this.story?.racing && this.story?.race !== 'done' && this.flight.pos.z < -68) { j.story.oldtown = 1; this.hud.banner('Old Town', 'New district'); this.save(); }
    // shiny finds
    if (this.finds?.update(dt, this.titleT + j.playtime, this.flight.pos)) {
      const id = rollFind(), d = ITEMS[id];
      add(j.items, id, 1);
      this.audio.play(d.rarity === 'Treasure' ? 'levelup' : 'pickup');
      if (d.rarity === 'Treasure') { this.hud.banner(`${d.icon} ${d.name}`, 'Treasure!'); if (this.flight.mode === 'flying') this.slow = Math.max(this.slow, 1.2); }
      else this.hud.toast(`Found: ${d.icon} ${d.name} (${d.rarity})`);
      if (!j.story.pawnHint) { j.story.pawnHint = 1; setTimeout(() => this.hud.toast("Sell shiny things to Biscuit at the pawn shop in Old Town"), 2600); }
      this.save();
    }
    this.crewTick();
    this.checkTrouble();
    this.crewFly?.update(dt, j.crew);
    if (this.trouble && !carrying && !sGoal && !this.finale?.isChasing && Math.floor(j.playtime / 6) % 2 === 0) this.hud.goal(this.trouble.text);
    this.biscuit.anim(j.playtime, Math.hypot(this.flight.pos.x - this.pawnPos.x, this.flight.pos.z - this.pawnPos.z) < 8 ? 1 : 0);
    // other actions when no passenger action is offered
    const grounded = this.flight.mode === 'perched' || this.flight.mode === 'swimming';
    const atMarket = grounded && this.flight.perchedOn?.name === 'quay' && Math.hypot(this.flight.pos.x - this.marketPos.x, this.flight.pos.z - this.marketPos.z) < 10;
    if (!label) {
      const perched = this.flight.mode === 'perched';
      const onTree = perched && this.flight.perchedOn?.name === 'tree';
      const treeKey = onTree ? `${Math.round(this.flight.perchedOn!.min.x)},${Math.round(this.flight.perchedOn!.min.z)}` : '';
      if (atMarket) { label = 'Open the market'; if (inp.state.action) this.openMarket(); }
      else if (perched && !carrying && Math.hypot(this.flight.pos.x - this.pawnPos.x, this.flight.pos.z - this.pawnPos.z) < 6 && this.flight.pos.y < 4) {
        label = 'Visit Biscuit'; if (inp.state.action) this.openPawn();
      }
      else if (onTree && (this.treeCD[treeKey] ?? -1e9) < j.playtime) {
        label = 'Gather twigs';
        if (inp.state.action) { add(j.items, 'twigs', 3); this.treeCD[treeKey] = j.playtime + 60; this.hud.toast('+3 twigs'); this.audio.play('pickup'); this.save(); }
      }
      else if (perched && !carrying && this.village.isHome(this.flight.pos) && (j.story.c2 ?? 0) >= 4 && BUILDS.some((b) => !(j.builds[b.id] >= 1) && Object.entries(b.needs).every(([k, n]) => count(j.items, k) >= n)) && !(j.chapter === 3 && !(j.story.night >= 1) && !this.isNight())) {
        label = 'Build at the village'; if (inp.state.action) this.openBuild();
      }
      else if (this.flight.mode === 'perched' && !carrying && j.chapter === 3 && !(j.story.night >= 1) && !this.isNight() && this.village.isHome(this.flight.pos)) {
        label = 'Rest until dusk';
        if (inp.state.action) { this.d.setHour(20.15); this.hud.banner('Dusk', 'You rested at the nest'); this.save(); }
      }
      else if (j.fish > 0 && this.flight.stamina < this.flight.staminaMax * 0.7) {
        label = 'Eat a fish';
        if (inp.state.action) { j.fish--; this.flight.stamina = this.flight.staminaMax; this.hud.toast('Gulp. Stamina full'); this.audio.play('pickup'); this.save(); }
      }
    }
    if (!label && grounded && j.tutorial >= 99 && this.flight.mode === 'perched') label = null;
    inp.setAction(label);
    if (this.flight.stamina < 1 && this.flight.mode === 'flying' && !this.tiredT) { this.hud.toast('Out of breath: glide down and rest'); this.tiredT = 4; }
    this.tiredT = Math.max(0, this.tiredT - dt);

    this.marketBeacon.setAlpha(j.fish > 0 && !this.jobs?.current ? MathUtils.clamp(this.flight.pos.distanceTo(this.marketPos) / 10 - 0.3, 0, 1) : 0);
    if (j.fish >= this.fishCap() && !this.jobs?.current && !this.fullNote && !this.finale?.isChasing) { this.fullNote = true; this.hud.goal('Pouch full: sell your fish at the fish market (green light)'); }
    if (j.fish < this.fishCap()) this.fullNote = false;
    this.chase.update(dt, this.flight, innerWidth < innerHeight);
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt);
      cam.position.add(new Vector3((Math.random() - 0.5), (Math.random() - 0.5), 0).multiplyScalar(this.shake * 0.25));
    }
    const groundY = this.d.waterH(this.flight.pos.x, this.flight.pos.z);
    this.audio.update(this.flight.speed, this.flight.pos.y - groundY, this.flight.mode === 'flying' || this.flight.mode === 'takeoff');
    this.hud.update(dt, cam, { stamina: this.flight.stamina, staminaMax: this.flight.staminaMax, heading: this.flight.yaw, target: this.story?.target(carrying) ?? this.finale?.target(carrying) ?? (!carrying && this.trouble && this.d.harbor.places[this.trouble.place] ? { pos: this.d.harbor.places[this.trouble.place], label: 'Crew' } : null) ?? (!carrying && j.fish >= this.fishCap() ? { pos: this.marketPos, label: 'Fish market' } : this.compassJobOrFind(carrying)), birdPos: this.flight.pos });
    j.playtime += dt;
    this.saveT += dt;
    if (this.saveT > 30) { this.saveT = 0; this.save(); }
    void t;
  }
}
