// The mole's journey (Phase 3, M1): dig through the ground under Old Town,
// sense worms and lost things through the dirt, eat to keep going, and sell
// finds to Biscuit through the pawn shop's cellar hatch.
import { Scene, PerspectiveCamera, Vector3, MathUtils, PointLight, Group, Mesh, BoxGeometry, CylinderGeometry, SphereGeometry, MeshStandardNodeMaterial, Sprite, SpriteNodeMaterial, AdditiveBlending, Color, TubeGeometry, TorusGeometry, CatmullRomCurve3, InstancedMesh, Matrix4, Quaternion, Euler, DoubleSide } from 'three/webgpu';
import { uv, vec2, vec4, mrt, vec3, smoothstep, uniform, float, sin, time, positionWorld, floor, fract, mix, mx_noise_float } from 'three/tsl';
import { Soil, vnoise } from './soil';
import { Mole } from '../animals/mole';
import type { Input } from '../game/input';
import type { HUD } from '../ui/hud';
import type { Audio } from '../game/audio';
import { ITEMS, rollFind, count, add } from '../game/items';
import { Screen, esc } from '../ui/screens';
import type { Harbor } from '../world/harbor';
import { Market, stallUnder, STALLS, ZONE, type Loot } from './market';
import { Sewer, SEWER, LEDGE, DUKE_X, DOOR_X, sewerDist } from './sewer';
import { Burrow } from './burrow';
import { Greyline, DUKE_UNDER, STAKES, STAKE_Y0, VAULT } from './greyline';
import { type Digger, SHIFT, SITES, DIG_TRAITS, crewRoom, digCandidate, haul, stars } from './moleCrew';
import { MOLE_TRACKS, REP_LEVELS, repLevel, moleOwned, moleNext, moleBlocker, moleCanBuy } from './moleTracks';

export interface MoleJourney {
  name: string;
  coins: number;
  hunger: number; stamina: number;
  items: Record<string, number>;
  tunnels: string[];
  pos: [number, number, number]; yaw: number;
  chapter: number;
  story: Record<string, number>;
  upgrades: { claws: number; belly: number; nose: number; pack: number; lamp: number; drill: number; burrow: number; crewT: number };
  playtime: number;
  /** Hired digger moles. */
  crew: Digger[];
  /** What the crew brought home, waiting by the nest. */
  haul: Record<string, number>;
}

const G = 2.4;                                   // Old Town ground level
export const HOME = new Vector3(-12, G - 1.7, -150);  // the home burrow, under the west side of Old Town
const CELLAR = new Vector3(25.6, G - 1.9, -111.2);    // under Kessler Pawn
const R = 0.21;
const UP = new Vector3(0, 1, 0);
const UP_H = new Vector3(0, R * 0.75, 0);                                 // tunnel radius (the mole is scaled up for a phone screen)

export function newMole(name: string): MoleJourney {
  return { name, coins: 0, hunger: 80, stamina: 100, items: {}, tunnels: [], pos: [HOME.x, HOME.y, HOME.z + 0.6], yaw: Math.PI, chapter: 1, story: {}, upgrades: { claws: 0, belly: 0, nose: 0, pack: 0, lamp: 0, drill: 0, burrow: 0, crewT: 0 }, playtime: 0, crew: [], haul: {} };
}

export function moleNameScreen(onDone: (name: string) => void, onBack: () => void) {
  const NAMES = ['Digby', 'Velvet', 'Molly', 'Snuffles', 'Burrows', 'Professor Paws', 'Mudge', 'Clod', 'Tilly Tunnels', 'Sir Shovel'];
  const s = new Screen('molename', `
    <div class="panel bottom">
      <h2>Name your mole</h2>
      <div class="namerow">
        <input type="text" maxlength="20" autocomplete="off" autocapitalize="words" spellcheck="false" aria-label="Mole name" />
        <button type="button" class="dice" data-a="dice" aria-label="Random name">🎲</button>
      </div>
      <p class="fine">Hold Dig to tunnel forward and drag to steer. Hold Sense to feel for worms and lost things through the dirt.</p>
      <div class="actions"><button type="button" class="link" data-a="back">Back</button><button type="button" class="primary" data-a="go">Start digging</button></div>
    </div>`);
  const input = s.q<HTMLInputElement>('input');
  const roll = () => { input.value = NAMES[Math.floor(Math.random() * NAMES.length)]; };
  roll();
  s.root.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest('button')?.dataset.a;
    if (a === 'dice') roll(); else if (a === 'go') onDone(input.value.trim() || 'Mole'); else if (a === 'back') onBack();
  });
  return s;
}

export interface MoleDeps {
  scene: Scene; camera: PerspectiveCamera; input: Input; hud: HUD; audio: Audio; harbor: Harbor;
  save(): void; setSurface(v: boolean): void; quit(): void; compile?(): Promise<void>;
}

interface Glow { pos: Vector3; kind: 'worm' | 'find'; sprite: Sprite; item?: string; mesh?: Mesh }
interface Up { stall: number; hole: Vector3; under: Vector3; underYaw: number; trip: Record<string, number>; coins: number; tins: number; t: number; hidden: boolean }
const POP = 'pop';
const SEWER_HIT = 'sewer';
interface Down { under: Vector3; underYaw: number; breach: Vector3; t: number }
const TOP = 2.5; // the square's paving

export class MoleGame {
  readonly soil = new Soil(G);
  readonly mole = new Mole();
  readonly pos = new Vector3();
  private yaw = 0;
  private pitch = 0;
  private trail: Vector3[] = [];
  private light = new PointLight(0xffd2a8, 3.2, 6, 2);
  private senseLight = new PointLight(0xff9a50, 0, 3, 2);
  private glows: Glow[] = [];
  private uSenseA = uniform(0);
  private sense = 0;
  private props = new Group();
  private hud: HTMLElement;
  private bars: { hunger: HTMLElement; sense: HTMLElement; noticed: HTMLElement };
  private spawnCD = 0;
  private toastCD = 0;
  private dug = 0;
  private saveT = 0;
  private fainting = 0;
  private sell: Screen | null = null;
  private lastCarve: Vector3 | null = null;
  readonly market: Market;
  /** Set while the mole is above ground at a market stall. */
  private up: Up | null = null;
  private popStall = -1;
  private stallGlows: Sprite[] = [];
  private hills = new Group();
  private hillMat: MeshStandardNodeMaterial | null = null;
  /** A soft pulsing ring round the way home while above ground. */
  private hole = new Mesh(new TorusGeometry(0.2, 0.012, 6, 32).rotateX(Math.PI / 2), new MeshStandardNodeMaterial({ color: 0x000000, emissive: 0xffc070, emissiveIntensity: 1.6, transparent: true, opacity: 0.4, depthWrite: false }));
  private noticedLabel!: HTMLElement;
  private warm = 0;
  readonly sewer = new Sewer();
  /** Set while the mole is in the sewer. */
  private down: Down | null = null;
  private sewerAt: Vector3 | null = null;
  private waterGlows: Sprite[] = [];
  private menu: Screen | null = null;
  private senseOn = false;
  private senseT = 0;
  private diveWas = false;
  private dugShown = -1;
  private trees: Vector3[] = [];
  private houses: Array<{ min: Vector3; max: Vector3 }> = [];
  readonly burrow: Burrow;
  readonly grey = new Greyline();
  /** Red Sense glows for story targets: under the Duke's throne, the stakes, the vault. */
  private storyGlows: Sprite[] = [];
  /** The Duke's court collapsing: a short scene in the sewer. */
  private cine: { t: number } | null = null;
  /** Pulling a stake: which one, and how far. */
  private pulling: { i: number; t: number } | null = null;
  private goalT = 0;
  /** Delayed story beats on the game's own clock: cleared on quit, so nothing fires over another screen. */
  private timers: Array<{ at: number; fn: () => void }> = [];
  private clock = 0;
  private later(ms: number, fn: () => void) { this.timers.push({ at: this.clock + ms / 1000, fn }); }
  private runTimers(dt: number) {
    this.clock += dt;
    const due = this.timers.filter((t) => t.at <= this.clock);
    if (!due.length) return;
    this.timers = this.timers.filter((t) => t.at > this.clock);
    for (const t of due) t.fn();
  }
  /** Riding the rail cart: 0..1 along the rails, and which way. */
  private ride: { t: number; dir: 1 | -1 } | null = null;
  private upTab = 0;
  /** Tone-mapping exposure the renderer should use underground. */
  readonly exposure = 1.25;
  menuOpen = false;

  constructor(private d: MoleDeps, readonly j: MoleJourney) {
    // emptied stalls restock 90 s of play later, remembered in the save
    this.market = new Market((i) => (j.story[`mk${i}`] ?? 0) <= j.playtime, (i) => { j.story[`mk${i}`] = j.playtime + 90; });
    d.scene.add(this.soil.root, this.mole.root, this.light, this.senseLight, this.props, this.market.root, this.hills);
    // render the market (and its shaders) once while loading, then hide it: no hitch on the first pop-up
    this.market.root.visible = true;
    this.hole.visible = true; d.scene.add(this.hole);
    this.warm = 3;
    d.scene.add(this.sewer.root, this.sewer.lightRoot);
    this.sewer.setActive(true);
    const st = j.story;
    if (st.sewer) this.sewer.setBreach(new Vector3(st.bwx, st.bwy, st.bwz));
    // running water: blue glows along the sewer in Sense
    for (let x = SEWER.x0 + 2; x < SEWER.x1; x += 6) { const sp = new Sprite(this.glowMats.water ??= this.glowMat('water')); sp.renderOrder = 9; sp.scale.setScalar(1.8); sp.position.set(x, SEWER.y, SEWER.z); sp.visible = false; d.scene.add(sp); this.waterGlows.push(sp); }
    // footsteps over the market: a broad green "vibration" glow under each stall in Sense
    for (const [x, z] of STALLS) { const sp = new Sprite(this.glowMats.stall ??= this.glowMat('stall')); sp.renderOrder = 9; sp.scale.setScalar(2.2); sp.position.set(x, G - 0.9, z); sp.visible = false; d.scene.add(sp); this.stallGlows.push(sp); }
    this.mole.root.scale.setScalar(1.25);
    // what's down here: tree roots under the trees, stone foundations under the houses
    for (const s of d.harbor.solids) {
      if (s.name === 'tree') this.trees.push(s.min.clone().add(s.max).multiplyScalar(0.5));
      // stone foundations, except Kessler Pawn's: Biscuit's cellar is under it, open from every side
      if (s.name.startsWith('oldtown ') && !(CELLAR.x > s.min.x && CELLAR.x < s.max.x && CELLAR.z > s.min.z && CELLAR.z < s.max.z)) this.houses.push({ min: s.min, max: s.max });
    }
    this.buildHome();
    this.buildCellar();
    this.pos.set(...j.pos);
    this.yaw = j.yaw;
    this.soil.load(j.tunnels);
    if (!j.tunnels.length) this.firstDig();
    // reputation arrived with M3: older saves get credit for what they already did
    st.rep ??= (st.stolen ?? 0) * 8 + (st.biscuit ?? 0) * 2 + (st.mkt ? 40 : 0) + (st.duke ? 60 : 0);
    st.shift ??= Math.floor(j.playtime / SHIFT);
    this.burrow = new Burrow(this.soil, HOME);
    this.burrow.cartAt = st.cartAt ?? 0;
    d.scene.add(this.burrow.root, this.burrow.lightRoot, this.grey.root, this.grey.lightRoot);
    if (st.war && st.boss) this.sewer.courtGone(!!st.collapse);
    if (st.gv) this.grey.openVault(this.soil, false);
    if (st.plans) this.grey.plansTaken();
    this.refreshStory();
    if (j.chapter >= 6 && !st.endSeen) this.later(1500, () => this.showEnding());
    this.applyUpgrades();
    // camera trail: back along the heading while that's open tunnel, else stay on the mole
    // walk back along the tunnel, bending with it, so the camera starts behind the mole
    const backDir = new Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const cur = this.pos.clone(), tryDir = new Vector3();
    this.trail.push(cur.clone());
    for (let i = 1; i < 40; i++) {
      for (const a of [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1]) {
        tryDir.copy(backDir).applyAxisAngle(UP, a);
        const p = cur.clone().addScaledVector(tryDir, 0.03);
        if (this.soil.open(p, 0.03)) { cur.copy(p); backDir.copy(tryDir); break; }
      }
      this.trail.push(cur.clone());
    }
    d.camera.position.copy(this.trail[20]).add(new Vector3(0, 0.1, 0));
    if (!this.soil.open(d.camera.position, 0.02)) d.camera.position.copy(this.trail[20]);
    // HUD: hunger, stamina, sense meter
    this.hud = document.createElement('div');
    this.hud.className = 'mole-hud';
    this.hud.innerHTML = `<div class="bar hunger"><span>Hunger</span><i><b></b></i></div><div class="bar sense"><span>Sense</span><i><b></b></i></div><div class="bar noticed" hidden><span>Noticed</span><i><b></b></i></div>`;
    document.body.appendChild(this.hud);
    this.noticedLabel = this.hud.querySelector('.noticed span')!;
    this.bars = { hunger: this.hud.querySelector('.hunger b')!, sense: this.hud.querySelector('.sense b')!, noticed: this.hud.querySelector('.noticed b')! };
    document.body.classList.add('mole');
    d.input.setLabels('Dig', 'Sense');
    d.setSurface(false);
    d.hud.setCoins(j.coins, 0, true);
    this.spawnAround(true);
    d.hud.goal(this.goal());
  }

  dispose() {
    this.d.scene.remove(this.soil.root, this.mole.root, this.light, this.senseLight, this.props, this.market.root, this.hills);
    for (const sp of this.stallGlows) this.d.scene.remove(sp);
    this.d.scene.remove(this.hole); this.hole.geometry.dispose(); (this.hole.material as any).dispose();
    this.market.dispose();
    this.d.scene.remove(this.sewer.root, this.sewer.lightRoot); this.sewer.dispose();
    this.d.scene.remove(this.burrow.root, this.burrow.lightRoot); this.burrow.dispose();
    this.d.scene.remove(this.grey.root, this.grey.lightRoot); this.grey.dispose();
    for (const sp of this.storyGlows) this.d.scene.remove(sp);
    for (const sp of this.waterGlows) this.d.scene.remove(sp);
    this.menu?.root.remove();
    this.hills.traverse((o: any) => { if (o.isMesh) o.geometry.dispose(); });
    this.hillMat?.dispose();
    for (const g of this.glows) { this.d.scene.remove(g.sprite); if (g.mesh) this.d.scene.remove(g.mesh); }
    this.glows = [];
    this.soil.dispose();
    this.mole.dispose();
    const mats = new Set<any>();
    this.props.traverse((o: any) => { if (o.isMesh) { o.geometry.dispose(); mats.add(o.material); } });
    for (const m of mats) m.dispose();
    for (const m of Object.values(this.glowMats)) m.dispose();
    this.wormMat?.dispose(); this.wormGeo?.dispose();
    this.hud.remove();
    this.sell?.root.remove();
    document.body.classList.remove('mole', 'mole-ride', 'mole-away', 'mole-cine');
    this.timers = [];
    this.d.input.setLabels('Flap', 'Dive');
    this.d.setSurface(true);
  }

  /** Store position and tunnels in the journey before a save. */
  snapshot() {
    if (this.fainting > 0) { this.j.hunger = Math.max(this.j.hunger, 50); this.j.pos = [HOME.x, HOME.y, HOME.z + 0.6]; this.j.tunnels = this.soil.save(); return; }
    const away = this.up ?? this.down;
    const p = away ? away.under : this.pos;
    this.j.pos = [p.x, p.y, p.z];
    this.j.yaw = away ? away.underYaw : this.yaw;
    this.j.tunnels = this.soil.save();
  }

  focus() { return this.pos; }

  // ------------------------------------------------------------------ world pieces
  private firstDig() {
    // the home burrow: a rounded chamber with a short bolt-hole, as real moles dig
    this.soil.carve(HOME, 0.75, 0.15);
    this.soil.carve(HOME.clone().add(new Vector3(0.5, -0.1, 0.2)), 0.6, 0.15);
    for (let i = 0; i <= 6; i++) { const c = HOME.clone().add(new Vector3(0, 0, 0.7 + i * 0.12)); this.soil.carve(c, R); this.soil.carve(c.add(new Vector3(0, R * 0.6, 0)), R * 0.85); }
    // Biscuit's cellar: a little room of open space under the shop
    for (let x = -0.9; x <= 0.9; x += 0.3) for (let z = -1.2; z <= 1.2; z += 0.3) this.soil.carve(CELLAR.clone().add(new Vector3(x, 0.2, z)), 0.55, 0.03);
    this.soil.flush(true);
  }

  private buildHome() {
    // a nest of dry leaves and grass in the chamber, like a real mole's
    const leaf = new MeshStandardNodeMaterial({ roughness: 0.9, side: DoubleSide });
    const n = 420;
    const leaves = new InstancedMesh(new SphereGeometry(1, 8, 4), leaf, n);
    const m = new Matrix4(), q = new Quaternion(), e = new Euler(), sc = new Vector3(), p = new Vector3();
    const cols = [new Color(0x2e2114), new Color(0x3b2e1b), new Color(0x241a10), new Color(0x46391f), new Color(0x1d160d), new Color(0x2f2a14)];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 0.55;
      p.set(HOME.x + Math.cos(a) * r, HOME.y - 0.71 + Math.random() * 0.05 + r * r * 0.5, HOME.z + Math.sin(a) * r);
      e.set((Math.random() - 0.5) * 0.8, Math.random() * 6.3, (Math.random() - 0.5) * 0.8);
      sc.set(0.012 + Math.random() * 0.012, 0.0025, 0.007 + Math.random() * 0.006);
      leaves.setMatrixAt(i, m.compose(p, q.setFromEuler(e), sc));
      leaves.setColorAt(i, cols[i % cols.length]);
    }
    leaves.receiveShadow = true;
    this.props.add(leaves);
  }

  private buildCellar() {
    // brick back wall, a wooden shelf of junk, a hatch in the ceiling with light around it
    const brick = new MeshStandardNodeMaterial({ roughness: 0.9 });
    {
      // running-bond bricks with sunken mortar, laid along the wall (z) and up (y)
      const p = positionWorld, row = p.y.div(0.075), rowI = floor(row);
      const col = p.z.div(0.21).add(fract(rowI.mul(0.5)));
      const mortar = smoothstep(0.07, 0.02, fract(row)).max(smoothstep(0.035, 0.01, fract(col))).max(smoothstep(0.965, 0.99, fract(col)));
      const tint = mx_noise_float(vec3(floor(col), rowI, 1.7).mul(1.3)).mul(0.5).add(0.5);
      const grime = mx_noise_float(p.mul(9)).mul(0.5).add(0.5);
      const b = mix(vec3(0.16, 0.05, 0.035), vec3(0.24, 0.09, 0.05), tint).mul(grime.mul(0.4).add(0.7));
      brick.colorNode = mix(b, vec3(0.2, 0.19, 0.17), mortar);
      brick.roughnessNode = mix(float(0.85), float(1), mortar);
    }
    const wall = new Mesh(new BoxGeometry(0.1, 1.2, 2.8), brick);
    wall.position.copy(CELLAR).add(new Vector3(1.05, 0.25, 0));
    this.props.add(wall);
    const wood = new MeshStandardNodeMaterial({ color: 0x5b4632, roughness: 0.8 });
    const shelf = new Mesh(new BoxGeometry(0.3, 0.04, 1.4), wood); shelf.position.copy(CELLAR).add(new Vector3(0.88, 0.35, 0)); this.props.add(shelf);
    for (let i = 0; i < 6; i++) {
      const jar = new Mesh(new CylinderGeometry(0.05, 0.05, 0.14, 10), new MeshStandardNodeMaterial({ color: [0x6f8f6a, 0x8a6a3a, 0x3d4a5a][i % 3], roughness: 0.3 }));
      jar.position.copy(CELLAR).add(new Vector3(0.88, 0.44, -0.6 + i * 0.24)); this.props.add(jar);
    }
    const hatch = new Mesh(new BoxGeometry(0.5, 0.04, 0.5), wood); hatch.position.copy(CELLAR).add(new Vector3(0.3, 0.78, 0)); this.props.add(hatch);
    const glow = new MeshStandardNodeMaterial({ roughness: 1 }); glow.emissiveNode = vec3(1, 0.8, 0.5).mul(2.5);
    const crack = new Mesh(new BoxGeometry(0.52, 0.01, 0.02), glow); crack.position.copy(hatch.position).add(new Vector3(0, -0.025, 0.25)); this.props.add(crack);
    const l = new PointLight(0xffd8a0, 1.2, 3, 2); l.position.copy(hatch.position).add(new Vector3(0, -0.2, 0)); this.props.add(l);
    // a little bell on a string: knock and Biscuit opens the hatch
    const bell = new Mesh(new SphereGeometry(0.03, 10, 8), new MeshStandardNodeMaterial({ color: 0xc89b3c, roughness: 0.3, metalness: 1 }));
    bell.position.copy(hatch.position).add(new Vector3(-0.3, -0.25, 0)); this.props.add(bell);
  }

  // ------------------------------------------------------------------ worms and finds
  private glowMats: Partial<Record<'worm' | 'find' | 'stall' | 'water' | 'red', SpriteNodeMaterial>> = {};
  private glowSprite(kind: 'worm' | 'find') {
    const s = new Sprite(this.glowMats[kind] ??= this.glowMat(kind));
    s.renderOrder = 9;
    s.scale.setScalar(kind === 'worm' ? 0.35 : 0.5);
    return s;
  }
  private glowMat(kind: 'worm' | 'find' | 'stall' | 'water' | 'red') {
    const m = new SpriteNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: AdditiveBlending, fog: false });
    const r = uv().sub(0.5).length();
    const c = kind === 'red' ? vec3(1.0, 0.22, 0.12).mul(0.8) : kind === 'worm' ? vec3(1.0, 0.45, 0.55) : kind === 'water' ? vec3(0.35, 0.6, 1.0).mul(0.6) : kind === 'stall' ? vec3(0.5, 0.9, 0.4).mul(0.6) : vec3(1.0, 0.8, 0.35);
    m.colorNode = c.mul(smoothstep(0.5, 0.0, r).pow(2)).mul(this.uSenseA.mul(0.85).add(0.15)).mul(sin(time.mul(kind === 'worm' ? 4 : 2)).mul(0.15).add(0.85));
    // additive: write nothing into the normal / velocity targets, or the AO draws a dark box around it
    m.mrtNode = mrt({ normal: vec4(0), velocity: vec4(0), metalrough: vec2(0) });
    return m;
  }

  private spawnAround(initial = false) {
    const worms = this.glows.filter((g) => g.kind === 'worm').length;
    const finds = this.glows.filter((g) => g.kind === 'find').length;
    const want = { worm: 8, find: 5 };
    for (const kind of ['worm', 'find'] as const) {
      let have = kind === 'worm' ? worms : finds;
      for (let tries = 0; have < want[kind] && tries < 30; tries++) {
        const a = Math.random() * Math.PI * 2, r = (initial ? 2 : 5) + Math.random() * (kind === 'worm' ? 6 : 12);
        const p = new Vector3(this.pos.x + Math.cos(a) * r, G - 0.5 - Math.random() * (kind === 'worm' ? 1.6 : 4.5), this.pos.z + Math.sin(a) * r);
        if (this.soil.open(p) || this.blocked(p)) continue;
        const sprite = this.glowSprite(kind);
        sprite.position.copy(p);
        this.d.scene.add(sprite);
        const g: Glow = { pos: p, kind, sprite };
        if (kind === 'find') g.item = rollFind(1 - Math.pow(Math.random(), 1 + this.j.upgrades.nose * 0.35));
        else g.mesh = this.wormMesh(p);
        this.glows.push(g);
        have++;
      }
    }
  }

  private wormMat: MeshStandardNodeMaterial | null = null;
  private wormGeo: TubeGeometry | null = null;
  private wormMesh(p: Vector3) {
    if (!this.wormGeo) {
      // an earthworm: one tapered tube along a lazy S, with ring segments and a pale saddle (clitellum)
      const pts = [0, 1, 2, 3, 4, 5, 6].map((i) => new Vector3(Math.sin(i * 0.9) * 0.025, Math.sin(i * 0.5) * 0.006, i * 0.024 - 0.072));
      const g = new TubeGeometry(new CatmullRomCurve3(pts), 40, 0.0075, 8, false);
      const pos = g.attributes.position, uvA = g.attributes.uv, n = new Vector3(), c = new Vector3();
      const curve = new CatmullRomCurve3(pts);
      for (let i = 0; i < pos.count; i++) {
        const t = uvA.getX(i);
        curve.getPointAt(t, c);
        n.fromBufferAttribute(pos, i).sub(c);
        const taper = Math.min(1, t * 8, (1 - t) * 5) * 0.6 + 0.4;
        n.multiplyScalar(taper);
        pos.setXYZ(i, c.x + n.x, c.y + n.y, c.z + n.z);
      }
      g.computeVertexNormals();
      this.wormGeo = g;
      const m = new MeshStandardNodeMaterial({ roughness: 0.3 });
      const t = uv().x;
      const rings = smoothstep(0.35, 0.5, fract(t.mul(70)).sub(0.5).abs()).mul(0.25);
      const saddle = smoothstep(0.26, 0.3, t).mul(smoothstep(0.42, 0.38, t));
      m.colorNode = mix(vec3(0.42, 0.13, 0.14), vec3(0.6, 0.27, 0.25), saddle).mul(float(1).sub(rings));
      this.wormMat = m;
    }
    const g = new Mesh(this.wormGeo, this.wormMat!);
    g.position.copy(p); g.rotation.y = Math.random() * 6;
    this.d.scene.add(g);
    return g;
  }

  private removeGlow(g: Glow) {
    this.d.scene.remove(g.sprite);
    if (g.mesh) this.d.scene.remove(g.mesh);
    this.glows = this.glows.filter((x) => x !== g);
  }

  // ------------------------------------------------------------------ soil rules
  /** Why the mole can't dig here, or null. */
  private blocked(p: Vector3): string | null {
    if (sewerDist(p) < SEWER.r + 0.18) return SEWER_HIT;
    if (p.y > G - 0.6) return stallUnder(p, 0.1) >= 0 ? POP : 'Too close to the street above. Pop up under the market stalls instead';
    if (p.y < G - 7) return 'Solid bedrock. Too deep to dig';
    if (p.x < -105 || p.x > 105 || p.z < -255 || p.z > -70) return 'The ground is too hard past here';
    if (this.j.upgrades.claws < 2) for (const h of this.houses) if (p.x > h.min.x + 0.3 && p.x < h.max.x - 0.3 && p.z > h.min.z + 0.3 && p.z < h.max.z - 0.3 && p.y > G - 2.6) return 'A stone foundation. Dig under or around it (Diamond-edge claws cut through)';
    if (this.j.upgrades.claws < 1) for (const t of this.trees) if (Math.hypot(p.x - t.x, p.z - t.z) < 1.0 && p.y > G - 1.6) return 'Thick tree roots. Go around them (Steel-tipped claws cut through)';
    if (Math.abs(p.x - CELLAR.x) < 1.05 && Math.abs(p.z - CELLAR.z) < 1.5 && p.y > CELLAR.y + 0.7) return 'The cellar floor above';
    return null;
  }

  /** Digging speed by soil: loam is quick, clay slow, gravel slower. */
  private hardness(p: Vector3) {
    const depth = G - p.y + (vnoise(p.x * 3.1, p.y * 3.1, p.z * 3.1) - 0.5) * 0.7;
    return depth < 2.6 ? 1 : depth < 5 ? 0.6 : 0.4;
  }

  private soilName(p: Vector3) { const k = this.hardness(p); return k >= 1 ? 'Loam' : k >= 0.5 ? 'Clay' : 'Gravel'; }

  // ------------------------------------------------------------------ frame
  /** Returns the action label, or null. */
  update(dt: number): string | null {
    const j = this.j, inp = this.d.input.state;
    j.playtime += dt;
    this.runTimers(dt);
    this.tickCrew();
    if (j.chapter === 3 && j.crew.length && !this.menuOpen && Math.floor(j.playtime) !== Math.floor(j.playtime - dt)) this.d.hud.goal(this.goal(), false);
    this.burrow.update(dt, this.pos);
    if (this.fainting > 0) { this.updateFaint(dt); return null; }
    this.market.tick(dt);
    if (this.warm > 0 && --this.warm === 0) {
      // compile the market and sewer shaders while they're visible, then hide them
      const hide = () => { if (!this.up) { this.market.root.visible = false; this.hole.visible = false; } if (!this.down) this.sewer.setActive(false); };
      if (this.d.compile) this.d.compile().then(hide, hide); else hide();
    }
    if (this.cine) return this.updateCine(dt);
    if (this.pulling) return this.updatePull(dt);
    if (this.ride) return this.updateRide(dt);
    if (this.down) return this.updateDown(dt);
    if (this.up) return this.updateUp(dt);
    // steer: the stick turns the snout; pitch is slower and limited so tunnels stay walkable
    this.yaw -= inp.steerX * 1.9 * dt;
    this.pitch = MathUtils.clamp(this.pitch + inp.steerY * 1.1 * dt, -1.0, 1.0);
    if (Math.abs(inp.steerY) < 0.1) this.pitch *= Math.exp(-dt * 1.2); // drift back to level
    const fwd = new Vector3(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch));
    let digging = 0, walking = 0;
    if (inp.flap && j.stamina > 0) {
      const head = this.pos.clone().addScaledVector(fwd, 0.24);
      // probe just past the carve front (carves reach 0.31 m ahead): solid there means fresh ground,
      // so every centimetre pushed forward is real digging that costs stamina and counts
      const open = this.soil.open(this.pos.clone().addScaledVector(fwd, 0.34), 0.02);
      if (open) {
        const step = Math.min(0.08, 1.2 * dt);
        this.pos.addScaledVector(fwd, step);
        walking = 1;
      } else {
        const why = this.blocked(head);
        if (why === POP || why === SEWER_HIT) {
          if (why === SEWER_HIT && this.toastCD <= 0) { this.d.hud.toast(this.j.story.sewer ? 'The sewer wall: press the action button to climb in' : 'Old brickwork, with water rushing behind it. Press the action button to break in'); this.toastCD = 4; }
        }
        else if (why) {
          if (this.toastCD <= 0) { this.d.hud.toast(why); this.toastCD = 2.5; this.d.audio.play('bump'); }
        } else {
          const k = this.hardness(head) * (1 + this.j.upgrades.claws * 0.35) * (this.j.upgrades.drill >= 2 ? 1.5 : 1);
          const step = Math.min(0.06, 0.75 * k * dt);
          const c = this.pos.clone().addScaledVector(fwd, 0.1);
          const a = this.lastCarve && this.lastCarve.distanceTo(c) < 0.3 ? this.lastCarve : c;
          this.soil.carveCapsule(a, c, R, 0.14);
          // headroom over the back (an egg-shaped run) so the camera can look down along the mole
          this.soil.carveCapsule(a.clone().add(UP_H), c.clone().add(UP_H), R * 0.85, 0.12);
          this.lastCarve = c;
          this.pos.addScaledVector(fwd, step);
          this.dug += step;
          j.story.dug = (j.story.dug ?? 0) + step;
          j.stamina = Math.max(0, j.stamina - (6 / k) * (j.upgrades.drill >= 1 ? 0.5 : 1) * dt);
          digging = 1;
          if (j.stamina <= 0) this.d.hud.toast('Out of breath. Stop and rest a moment');
        }
      }
    }
    if (!digging) j.stamina = Math.min(100, j.stamina + (walking ? 4 : 14) * dt);
    // keep the body inside the tunnel: nudge back toward open space
    if (!this.soil.open(this.pos, 0.02)) {
      for (const t of this.trail) if (this.soil.open(t, 0.05)) { this.pos.lerp(t, Math.min(1, dt * 6)); break; }
    }
    // gravity: in chambers and down shafts the mole drops onto the floor (only when not digging)
    if (!digging) {
      this.lastCarve = null;
      let floor = this.pos.y;
      const q = this.pos.clone();
      for (let k = 0; k < 40; k++) { q.y -= 0.02; if (!this.soil.open(q)) break; floor = q.y; }
      const want = floor - 0.01 + R;
      if (this.pos.y > want + 0.02) this.pos.y = Math.max(want, this.pos.y - 1.6 * dt);
    }
    this.toastCD -= dt;
    // hunger
    const hungerMax = 100 + j.upgrades.belly * 40;
    j.hunger = Math.max(0, j.hunger - (0.28 + digging * 0.5) * dt);
    if (j.hunger <= 0) { this.startFaint(); return null; }
    // sense
    // Sense: a tap toggles it (one thumb steers, the other digs), a hold works too
    if (inp.dive && !this.diveWas) { this.senseOn = !this.senseOn; this.senseT = 0; }
    if (inp.dive) this.senseT += dt;
    if (!inp.dive && this.diveWas && this.senseT > 0.45) this.senseOn = false;
    this.diveWas = inp.dive;
    this.d.input.setPressed('dive', this.senseOn);
    this.sense = MathUtils.damp(this.sense, this.senseOn ? 1 : 0, 6, dt);
    this.uSenseA.value = this.sense;
    this.soil.uSense.value = this.sense;
    this.senseLight.intensity = this.sense * 1.4;
    // worms and finds
    let signal = 0;
    const range = 7 + j.upgrades.nose * 4;
    for (const g of [...this.glows]) {
      const dd = g.pos.distanceTo(this.pos);
      if (dd < range) signal = Math.max(signal, 1 - dd / range);
      g.sprite.visible = dd < (this.sense > 0.2 ? range : 2.2);
      if (g.mesh) { g.mesh.rotation.y += dt * 0.8; g.mesh.visible = this.soil.open(g.pos, -0.12); }
      if (dd < 0.34) {
        if (g.kind === 'worm') {
          // with a pantry, a well-fed mole saves the worm for later, as real moles do
          const room = this.pantryCap() - (j.story.pantry ?? 0);
          if (j.upgrades.burrow >= 1 && room > 0 && j.hunger >= hungerMax * 0.75) {
            j.story.pantry = (j.story.pantry ?? 0) + 1;
            j.story.stored = (j.story.stored ?? 0) + 1;
            this.burrow.setPantry(j.story.pantry);
            this.d.hud.toast(`Saved a worm for the pantry (${j.story.pantry}/${this.pantryCap()})`);
            if (j.chapter === 3) { this.d.hud.goal(this.goal()); this.checkChapter(); }
          } else {
            j.hunger = Math.min(hungerMax, j.hunger + 14);
            j.story.worms = (j.story.worms ?? 0) + 1;
            this.d.hud.toast(j.story.worms <= 5 ? `Ate a worm (${j.story.worms}/5)` : 'Ate a worm');
          }
          this.d.audio.play('pickup');
        } else {
          const cap = 6 + j.upgrades.pack * 4;
          const carried = Object.entries(j.items).reduce((a, [k, n]) => a + (ITEMS[k]?.kind === 'valuable' ? n : 0), 0);
          if (carried >= cap) { if (this.toastCD <= 0) { this.d.hud.toast(`Your pockets are full (${cap}). Sell at Biscuit's cellar`); this.toastCD = 3; } continue; }
          const it = ITEMS[g.item!];
          add(j.items, g.item!, 1);
          if (it.rarity === 'Treasure') this.d.hud.banner(`${it.icon} ${it.name}`, 'Treasure!'); else this.d.hud.toast(`Dug up: ${it.icon} ${it.name}`);
          this.d.audio.play(it.rarity === 'Treasure' ? 'levelup' : 'coin');
        }
        this.removeGlow(g);
        this.d.hud.goal(this.goal());
        this.checkChapter();
      } else if (dd > 30) this.removeGlow(g);
    }
    for (const sp of this.stallGlows) sp.visible = this.sense > 0.2 && sp.position.distanceTo(this.pos) < 40;
    for (const sp of this.storyGlows) { const dd = sp.position.distanceTo(this.pos); sp.visible = this.sense > 0.2 && dd < 45 && dd > 1.3; }
    this.storyTick(dt);
    if (this.cine) return null;
    for (const sp of this.waterGlows) sp.visible = this.sense > 0.2 && sp.position.distanceTo(this.pos) < 30;
    { const head = this.pos.clone().addScaledVector(fwd, 0.24); this.sewerAt = sewerDist(head) < SEWER.r + 0.3 ? head : null; }
    this.popStall = this.pos.y > G - 1.0 && stallUnder(this.pos, 0.15) >= 0 ? stallUnder(this.pos, 0.15) : -1;
    const dm = Math.floor(j.story.dug ?? 0);
    if (dm !== this.dugShown) { this.dugShown = dm; if (j.chapter === 1 && dm <= 8) this.d.hud.goal(this.goal(), dm === 8); if (dm === 8) this.checkChapter(); }
    this.spawnCD -= dt;
    if (this.spawnCD <= 0) { this.spawnCD = 3; this.spawnAround(); }
    // trail for the camera, a point every few centimetres
    if (this.trail[0].distanceTo(this.pos) > 0.03) { this.trail.unshift(this.pos.clone()); if (this.trail.length > 60) this.trail.pop(); }
    this.soil.flush();
    // mole pose: feet on the tunnel floor, body along the heading
    this.mole.dig = MathUtils.damp(this.mole.dig, digging, 8, dt);
    this.mole.walk = MathUtils.damp(this.mole.walk, walking, 8, dt);
    this.mole.update(dt);
    this.mole.root.position.copy(this.pos).add(new Vector3(0, -R * 0.95, 0));
    this.mole.root.rotation.set(0, this.yaw, 0, 'YXZ');
    this.mole.root.rotateX(-this.pitch);
    this.camera(dt, fwd);
    this.mole.root.visible = this.d.camera.position.distanceTo(this.pos) > 0.2;
    this.updateHud(signal);
    this.d.hud.update(dt, this.d.camera, { stamina: j.stamina, staminaMax: 100, heading: this.yaw, target: this.target(), birdPos: this.pos });
    // autosave every 30 s
    this.saveT += dt;
    if (this.saveT > 30) { this.saveT = 0; this.d.save(); }
    return this.action(inp.action);
  }

  private camera(dt: number, fwd: Vector3) {
    // ride the path the mole has already dug, up in the headroom, looking down over its back
    const cam = this.d.camera;
    const back = this.trail[Math.min(this.trail.length - 1, 20)];
    const want = back.clone().add(new Vector3(0, 0.2, 0));
    for (let k = 0; k < 4 && !this.soil.open(want, 0.04); k++) want.y -= 0.04;
    if (!this.soil.open(want, 0.02)) want.copy(back);
    cam.position.lerp(want, 1 - Math.exp(-dt * 7));
    // never sit inside the dirt (turning corners): fall back onto the path itself
    if (!this.soil.open(cam.position, 0.015)) {
      let best = want, bd = 1e9;
      for (const t of this.trail) { const dd = t.distanceTo(cam.position); if (dd < bd && this.soil.open(t, 0.03)) { bd = dd; best = t; } }
      cam.position.lerp(best, 0.5);
    }
    const look = this.pos.clone().addScaledVector(fwd, 0.45).add(new Vector3(0, 0.01, 0));
    cam.lookAt(look);
    if (Math.abs(cam.fov - 64) > 0.1) { cam.fov = 64; cam.updateProjectionMatrix(); }
    this.light.position.copy(cam.position).addScaledVector(fwd, 0.1).add(new Vector3(Math.cos(this.yaw) * 0.07, 0.03, -Math.sin(this.yaw) * 0.07));

    this.senseLight.position.copy(this.pos).addScaledVector(fwd, 0.3);
  }

  /** Compass target: Biscuit's hatch when carrying valuables, the nearest worm when hungry, else home. */
  private target(): { pos: Vector3; label: string } | null {
    const j = this.j;
    const st = j.story;
    if (j.chapter === 4 && !st.boss && st.war) return { pos: DUKE_UNDER, label: 'Throne' };
    if (j.chapter === 4 && !st.boss && !st.war && j.upgrades.burrow >= 4 && j.crew.length >= 3 && st.sewer) return { pos: new Vector3(st.bwx, SEWER.y, st.bwz), label: 'Sewer' };
    if (st.report && this.pulledCount() < STAKES.length) {
      let best: Vector3 | null = null, bd = 1e9;
      STAKES.forEach(([x, z], i) => { if ((st.stakesP ?? 0) & (1 << i)) return; const v = new Vector3(x, G - 1.4, z), dd = v.distanceTo(this.pos); if (dd < bd) { bd = dd; best = v; } });
      if (best && bd > 1) return { pos: best, label: 'Stake' };
    }
    if (st.gv && !st.plans) return { pos: VAULT, label: 'Greyline' };
    if (st.plans && !st.sunk && st.sewer) return { pos: new Vector3(st.bwx, SEWER.y, st.bwz), label: 'Sewer' };
    if (this.carrying() > 0) {
      const ws = j.upgrades.burrow >= 3 && this.pos.distanceTo(this.burrow.workshop) < this.pos.distanceTo(CELLAR);
      const at = ws ? this.burrow.workshop : CELLAR;
      return this.pos.distanceTo(at) > (ws ? 1 : 2.5) ? { pos: at, label: ws ? 'Workshop' : 'Biscuit' } : null;
    }
    if (j.hunger < 50) {
      let best: Glow | null = null, bd = 1e9;
      for (const g of this.glows) if (g.kind === 'worm') { const dd = g.pos.distanceTo(this.pos); if (dd < bd) { bd = dd; best = g; } }
      if (best) return { pos: best.pos, label: 'Worm' };
    }
    if (Object.keys(j.haul).length && !this.down && !this.up && this.pos.distanceTo(HOME) > 1.5) return { pos: HOME, label: 'Haul' };
    if (j.chapter === 3 && j.upgrades.crewT >= 1 && !j.crew.length && j.story.sewer && !this.down) return { pos: new Vector3(j.story.bwx, SEWER.y, j.story.bwz), label: 'Sewer' };
    if (j.chapter === 2 && j.story.sewer && !(j.story.mkt && j.story.duke) && !this.down) return { pos: new Vector3(j.story.bwx, SEWER.y, j.story.bwz), label: 'Sewer' };
    if (j.chapter === 2 && (j.story.stolen ?? 0) >= 3 && !j.story.sewer && !this.down) return { pos: new Vector3(this.pos.x < SEWER.x0 ? SEWER.x0 + 1 : this.pos.x > SEWER.x1 ? SEWER.x1 - 1 : this.pos.x, SEWER.y, SEWER.z), label: 'Running water' };
    if (j.chapter >= 2 && !this.up && !((j.story.stolen ?? 0) >= 3)) {
      let best: Vector3 | null = null, bd = 1e9;
      for (const [x, z] of STALLS) { const v = new Vector3(x, G, z), dd = v.distanceTo(this.pos); if (dd < bd) { bd = dd; best = v; } }
      if (best && bd > 2) return { pos: best, label: 'Market' };
    }
    return this.pos.distanceTo(HOME) > 12 ? { pos: HOME, label: 'Nest' } : null;
  }

  private updateHud(signal: number) {
    const j = this.j;
    this.bars.hunger.style.width = `${(j.hunger / (100 + j.upgrades.belly * 40)) * 100}%`;
    this.bars.hunger.parentElement!.parentElement!.classList.toggle('low', j.hunger < 25);
    this.bars.sense.style.width = `${Math.round(signal * 100)}%`;
  }

  // ------------------------------------------------------------------ actions and story
  private action(pressed: boolean): string | null {
    const j = this.j, st = j.story, B = this.burrow;
    { const a = this.storyAction(pressed); if (a) return a; }
    const flat = (p: Vector3, r: number, dy = 1.2) => Math.hypot(this.pos.x - p.x, this.pos.z - p.z) < r && Math.abs(this.pos.y - p.y) < dy;
    if (j.upgrades.burrow >= 5) {
      if (this.pos.distanceTo(B.railA) < 0.55) { if (pressed) this.startRide(1); return 'Ride the cart to the sewer'; }
      if (this.pos.distanceTo(B.railB) < 0.55) { if (pressed) this.startRide(-1); return 'Ride the cart home'; }
    }
    if (j.upgrades.burrow >= 4 && flat(B.hq, 0.75)) { if (pressed) this.openCrew(); return j.crew.length ? 'Crew map' : 'Map table'; }
    if (j.upgrades.burrow >= 3 && flat(B.workshop, 0.6) && this.carrying() > 0) { if (pressed) this.openSell(true); return "Call Biscuit's runner"; }
    if (this.pos.distanceTo(HOME) < 1.0) {
      const h = Object.values(j.haul).reduce((a, n) => a + n, 0);
      if (h > 0) { if (pressed) this.collectHaul(); return `Collect the crew's haul (${h})`; }
      const hungerMax = 100 + j.upgrades.belly * 40;
      if ((st.pantry ?? 0) > 0 && j.hunger < hungerMax - 14) {
        if (pressed) { st.pantry--; j.hunger = Math.min(hungerMax, j.hunger + 14); this.burrow.setPantry(st.pantry); this.d.hud.toast(`A worm from the pantry (${st.pantry} left)`); this.d.audio.play('pickup'); }
        return `Eat from the pantry (${st.pantry})`;
      }
      if (j.stamina < 95) {
        if (pressed) { j.stamina = 100; if (j.upgrades.burrow >= 2 && j.hunger < hungerMax * 0.5) j.hunger += 8; this.d.hud.toast(j.upgrades.burrow >= 2 ? 'A nap under the glow mushrooms' : 'A quick nap in the leaves'); this.d.save(); }
        return 'Nap in your nest';
      }
      if (j.crew.length && j.upgrades.burrow < 4) { if (pressed) this.openCrew(); return 'Crew board'; }
    }
    if (this.pos.distanceTo(CELLAR) < 1.4 && Object.entries(j.items).some(([k, n]) => n > 0 && ITEMS[k]?.kind === 'valuable')) {
      if (pressed) this.openSell();
      return 'Ring for Biscuit';
    }
    if (this.popStall >= 0) { if (pressed) this.popUp(this.popStall); return 'Pop up under the stall'; }
    if (this.sewerAt) { if (pressed) this.enterSewer(this.sewerAt); return j.story.sewer ? 'Climb into the sewer' : 'Break into the old sewer'; }
    return this.eatAction(pressed);
  }

  // ------------------------------------------------------------------ above ground
  private popUp(stall: number) {
    const j = this.j;
    const hole = new Vector3(this.pos.x, TOP, this.pos.z);
    this.up = { stall, hole, under: this.pos.clone(), underYaw: this.yaw, trip: {}, coins: 0, tins: 0, t: 0, hidden: true };
    this.d.input.setLabels('Walk', 'Sense');
    document.body.classList.add('mole-away');
    // a fresh molehill: crumbly topsoil pushed up between the setts
    if (!this.hills.children.some((h) => h.position.distanceTo(hole) < 0.3)) {
      const g = new SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2);
      const pa = g.attributes.position;
      for (let i = 0; i < pa.count; i++) { const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i); const n = 1 + (vnoise(x * 4 + 3, y * 4, z * 4) - 0.5) * 0.35; pa.setXYZ(i, x * n, y * n, z * n); }
      g.computeVertexNormals();
      this.hillMat ??= (() => {
        // loose, freshly turned earth: crumbs and little clods, darker where damp
        const m = new MeshStandardNodeMaterial({ roughness: 1 });
        const q = positionWorld.mul(55), crumbs = mx_noise_float(q).mul(0.5).add(0.5), clods = mx_noise_float(positionWorld.mul(14)).mul(0.5).add(0.5);
        m.colorNode = mix(vec3(0.07, 0.04, 0.022), vec3(0.17, 0.1, 0.055), crumbs.mul(0.6).add(clods.mul(0.4)));
        return m;
      })();
      const hill = new Mesh(g, this.hillMat);
      hill.scale.set(0.17, 0.075, 0.17); hill.position.copy(hole).add(new Vector3(0, -0.02, 0));
      hill.receiveShadow = hill.castShadow = true;
      this.hills.add(hill);
      // clods thrown out round the rim, and a dark crumb ring on the paving
      for (let i = 0; i < 14; i++) {
        const cg = new SphereGeometry(1, 7, 5); const cp = cg.attributes.position;
        for (let k = 0; k < cp.count; k++) { const f = 0.75 + Math.random() * 0.5; cp.setXYZ(k, cp.getX(k) * f, cp.getY(k) * f * 0.7, cp.getZ(k) * f); }
        cg.computeVertexNormals();
        const c = new Mesh(cg, this.hillMat); const a = Math.random() * 6.3, r = 0.17 + Math.random() * 0.14, sz = 0.012 + Math.random() * 0.02;
        c.scale.setScalar(sz); c.position.copy(hole).add(new Vector3(Math.cos(a) * r, sz * 0.4, Math.sin(a) * r)); c.castShadow = true;
        this.hills.add(c);
      }
    }
    this.d.setSurface(true);
    this.market.root.visible = true;
    this.hole.visible = true;
    this.soil.root.visible = false; this.burrow.root.visible = false;
    for (const g of this.glows) { g.sprite.visible = false; if (g.mesh) g.mesh.visible = false; }
    for (const sp of [...this.stallGlows, ...this.storyGlows]) sp.visible = false;
    this.light.intensity = 0; this.senseLight.intensity = 0;
    this.pos.copy(hole); this.pitch = 0;
    this.yaw = -Math.PI / 2; // face the trader's side
    this.senseOn = false; this.d.input.setPressed('dive', false);
    this.bars.noticed.parentElement!.parentElement!.hidden = false;
    this.noticedLabel.textContent = 'Hidden';
    this.d.camera.position.copy(hole).add(new Vector3(Math.min(0.4, STALLS[stall][0] + 0.42 - hole.x), 0.4, 0));
    j.story.popped = 1;
    this.d.hud.toast('You pop up under the stall. Stay under the cloth and watch the boots');
    this.d.audio.play('drop');
    this.d.hud.goal(this.goal());
  }

  private goDown(lost: boolean) {
    const u = this.up!, j = this.j;
    // what you grabbed is only yours once you're back down the hole
    const pieces = Object.values(u.trip).reduce((a, n) => a + n, 0) + u.tins;
    if (lost) { if (pieces) this.d.hud.toast('You dropped everything you grabbed'); }
    else if (pieces) {
      for (const [k, n] of Object.entries(u.trip)) add(j.items, k, n);
      this.earn(u.coins);
      j.story.stolen = (j.story.stolen ?? 0) + pieces;
      j.story.rep = (j.story.rep ?? 0) + pieces * 6;
      this.d.hud.toast(`Got away with it: ${[...Object.entries(u.trip).map(([k, n]) => `${ITEMS[k].icon}×${n}`), u.coins ? `${u.coins} Coins` : ''].filter(Boolean).join('  ')}`);
      this.d.audio.play('coin');
    }
    this.d.hud.setCoins(j.coins, 0, true);
    this.d.input.setLabels('Dig', 'Sense');
    document.body.classList.remove('mole-away');
    this.up = null;
    this.market.calm();
    this.d.setSurface(false);
    this.market.root.visible = false;
    this.hole.visible = false;
    this.soil.root.visible = true; this.burrow.root.visible = true;
    this.light.intensity = this.lampI();
    this.bars.noticed.parentElement!.parentElement!.hidden = true;
    this.pos.copy(u.under); this.yaw = u.underYaw; this.pitch = 0;
    // the camera trail goes back down the tunnel the mole came up
    const back = new Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.trail = this.trail.map((_, i) => { const p = this.pos.clone().addScaledVector(back, i * 0.03); return this.soil.open(p, 0.03) ? p : this.pos.clone(); });
    this.d.camera.position.copy(this.trail[20]).add(new Vector3(0, 0.1, 0));
    this.d.hud.goal(this.goal());
    this.d.save();
  }

  private updateUp(dt: number): string | null {
    const u = this.up!, j = this.j, inp = this.d.input.state, [sx, sz] = STALLS[u.stall];
    u.t += dt;
    this.yaw -= inp.steerX * 2.2 * dt;
    const fwd = new Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    let moving = 0;
    if (inp.flap && u.t > 0.6) {
      const n = this.pos.clone().addScaledVector(fwd, 0.75 * dt);
      n.x = MathUtils.clamp(n.x, sx + ZONE.x0, sx + ZONE.x1);
      n.z = MathUtils.clamp(n.z, sz - ZONE.dz, sz + ZONE.dz);
      this.market.pushOut(n);
      moving = n.distanceTo(this.pos) > 1e-4 ? 1 : 0;
      this.pos.copy(n);
    }
    // hunger keeps ticking up here too
    j.hunger = Math.max(0, j.hunger - 0.28 * dt);
    if (j.hunger <= 0) { this.goDown(true); this.startFaint(); return null; }
    // grab anything the snout touches
    for (const l of [...this.market.loot]) {
      if (l.stall !== u.stall || l.pos.distanceTo(this.pos) > 0.3) continue;
      if (l.id !== 'coins' && ITEMS[l.id]?.kind === 'valuable' && this.carrying() + Object.entries(u.trip).reduce((a, [k, n]) => a + (ITEMS[k]?.kind === 'valuable' ? n : 0), 0) >= 6 + j.upgrades.pack * 4) {
        if (this.toastCD <= 0) { this.d.hud.toast('Your pockets are full'); this.toastCD = 2.5; }
        continue;
      }
      this.market.take(l);
      if (l.id === 'coins') { u.coins += l.coins!; u.tins++; this.d.hud.setCoins(j.coins + u.coins, 0); this.d.hud.toast(`Grabbed ${l.coins} Coins from the cash tin. Get them home!`); this.d.audio.play('coin'); }
      else {
        u.trip[l.id] = (u.trip[l.id] ?? 0) + 1;
        const it = ITEMS[l.id];
        this.d.hud.toast(`Grabbed: ${it.icon} ${it.name}`); this.d.audio.play('pickup');
      }
      this.d.hud.goal(this.goal());
    }
    const res = this.market.update(dt, this.pos, moving > 0);
    this.bars.noticed.style.width = `${Math.round(res.noticed * 100)}%`;
    const hidden = stallUnder(this.pos, 0.05) === u.stall;
    if (hidden !== u.hidden) { u.hidden = hidden; this.noticedLabel.textContent = hidden ? 'Hidden' : 'Noticed'; }
    this.bars.noticed.parentElement!.parentElement!.classList.toggle('hot', res.noticed > 0.6);
    if (res.hm) this.d.hud.say('Hm?', res.hm, 'Market trader');
    if (res.shout) { this.d.hud.say(res.shout.text, res.shout.at, 'Market trader'); this.d.audio.play('scared'); }
    if (res.hit) {
      this.d.hud.toast('THWACK! The broom sends you tumbling back down your hole');
      this.d.audio.play('bump');
      this.goDown(true);
      return null;
    }
    // pose: climbing out of the hill, then on the paving
    const rise = MathUtils.smoothstep(u.t, 0, 0.6);
    this.mole.walk = MathUtils.damp(this.mole.walk, moving, 8, dt);
    this.mole.dig = MathUtils.damp(this.mole.dig, u.t < 0.6 ? 1 : 0, 8, dt);
    this.mole.update(dt);
    this.mole.root.position.copy(this.pos).add(new Vector3(0, -0.22 * (1 - rise), 0));
    this.mole.root.rotation.set(0, this.yaw, 0);
    // a low camera, just behind and above: the world as a mole sees it
    const cam = this.d.camera;
    // pull in closer if a trader is standing where the camera would be
    let back = 1.0;
    for (let k = 0; k < 6 && this.market.nearTrader(this.pos.clone().addScaledVector(fwd, -back)) < 0.35; k++) back -= 0.13;
    const want = this.pos.clone().addScaledVector(fwd, -back).add(new Vector3(0, 0.42, 0));
    // never outside the cloth while under the table, never through the table top
    if (u.hidden) { want.x = Math.min(want.x, sx + 0.4); want.z = MathUtils.clamp(want.z, sz - 1.5, sz + 1.5); want.y = Math.min(want.y, TOP + 0.72); }
    want.x = Math.max(want.x, sx + ZONE.x0 - 0.4);
    cam.position.lerp(want, 1 - Math.exp(-dt * 6));
    if (u.hidden) { cam.position.x = Math.min(cam.position.x, sx + 0.42); cam.position.y = Math.min(cam.position.y, TOP + 0.74); }
    cam.lookAt(this.pos.clone().addScaledVector(fwd, 0.6).add(new Vector3(0, 0.06, 0)));
    this.mole.root.visible = cam.position.distanceTo(this.pos) > 0.35;
    if (Math.abs(cam.fov - 54) > 0.1) { cam.fov = 54; cam.updateProjectionMatrix(); }
    this.updateHud(0);
    this.d.hud.update(dt, cam, { stamina: j.stamina, staminaMax: 100, heading: this.yaw, target: null, birdPos: this.pos });
    this.hole.position.copy(u.hole);
    (this.hole.material as any).opacity = 0.35 + Math.sin(u.t * 5) * 0.15;
    if (this.pos.distanceTo(u.hole) < 0.5 && u.t > 0.8) { if (inp.action) { this.goDown(false); return null; } return 'Dive back down'; }
    return this.eatAction(inp.action);
  }

  /** Called while a menu is open: keep the world alive behind it. */
  idle(dt: number) { this.runTimers(dt); if (this.down) this.sewer.update(dt, this.j.playtime, true); }

  /** Offer the snack with the least food in it when hungry. */
  private eatAction(pressed: boolean): string | null {
    const j = this.j, hungerMax = 100 + j.upgrades.belly * 40;
    const food = Object.values(ITEMS).filter((d) => d.kind === 'food' && count(j.items, d.id) > 0).sort((a, b) => a.food! - b.food!)[0];
    if (!food || j.hunger >= hungerMax - food.food! * 0.8) return null;
    if (pressed) { add(j.items, food.id, -1); j.hunger = Math.min(hungerMax, j.hunger + food.food!); this.d.hud.toast(`Munch. ${food.icon} ${food.name}`); this.d.audio.play('pickup'); }
    return `Eat ${food.name.toLowerCase()}`;
  }

  // ------------------------------------------------------------------ the sewer
  private enterSewer(head: Vector3) {
    const j = this.j, st = j.story;
    let bx = MathUtils.clamp(head.x, SEWER.x0 + 0.6, SEWER.x1 - 0.6);
    // never right on top of The Duke's court or the market door
    for (const [ox, r] of [[DUKE_X, 1.3], [DOOR_X, 1.1]]) if (Math.abs(bx - ox) < r) bx = ox + (bx < ox ? -r : r);
    const breach = new Vector3(bx, head.y, head.z);
    if (!st.sewer) { this.d.hud.banner('The old sewer', 'Chapter 2'); this.d.audio.play('levelup'); }
    else this.d.audio.play('drop');
    st.sewer = 1; st.bwx = breach.x; st.bwy = breach.y; st.bwz = breach.z;
    this.sewer.setBreach(breach);
    this.down = { under: this.pos.clone(), underYaw: this.yaw, breach, t: 0 };
    this.sewer.setActive(true);
    this.soil.root.visible = false; this.burrow.root.visible = false;
    for (const g of this.glows) { g.sprite.visible = false; if (g.mesh) g.mesh.visible = false; }
    for (const sp of [...this.stallGlows, ...this.waterGlows, ...this.storyGlows]) sp.visible = false;
    this.senseOn = false; this.d.input.setPressed('dive', false);
    this.d.input.setLabels('Walk', 'Sense');
    document.body.classList.add('mole-away');
    this.pos.set(breach.x, LEDGE.y, (LEDGE.z0 + LEDGE.z1) / 2);
    this.yaw = breach.x < DOOR_X ? Math.PI / 2 : -Math.PI / 2; // face along the ledge toward the market door
    this.d.camera.position.copy(this.pos).add(new Vector3(-Math.sin(this.yaw) * 0.7, 0.35, 0));
    this.d.hud.goal(this.goal());
    this.d.save();
  }

  private leaveSewer() {
    const u = this.down!;
    this.down = null;
    this.sewer.setActive(false);
    this.soil.root.visible = true; this.burrow.root.visible = true;
    this.d.input.setLabels('Dig', 'Sense');
    document.body.classList.remove('mole-away');
    this.light.intensity = this.lampI();
    this.pos.copy(u.under); this.yaw = u.underYaw + Math.PI; this.pitch = 0;
    const back = new Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    // facing back up the tunnel: the camera sits at the sewer end of it
    this.trail = this.trail.map(() => this.pos.clone().addScaledVector(back, 0.12));
    this.d.camera.position.copy(this.pos).addScaledVector(back, 0.1).add(new Vector3(0, 0.06, 0));
    this.d.hud.goal(this.goal());
    this.d.save();
  }

  private updateDown(dt: number): string | null {
    const u = this.down!, j = this.j, inp = this.d.input.state;
    u.t += dt;
    this.yaw -= inp.steerX * 2.2 * dt;
    const fwd = new Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    let moving = 0;
    if (inp.flap) {
      const n = this.pos.clone().addScaledVector(fwd, 0.85 * dt);
      n.x = MathUtils.clamp(n.x, SEWER.x0 + 0.3, SEWER.x1 - 0.3);
      n.z = MathUtils.clamp(n.z, LEDGE.z0 + 0.06, LEDGE.z1 - 0.04);
      // round the Duke's throne, not through it
      // round the Duke, his guards and the doorman, not through them
      for (const [ox, oz, r] of [...(this.sewer.court.visible ? [[DUKE_X, LEDGE.z0 + 0.1, 0.24], [DUKE_X - 0.42, LEDGE.z0 + 0.12, 0.2], [DUKE_X + 0.42, LEDGE.z0 + 0.12, 0.2]] : []), [DOOR_X + 0.32, LEDGE.z0 + 0.12, 0.14]]) {
        const dx = n.x - ox, dz = n.z - oz, d = Math.hypot(dx, dz);
        if (d < r) { if (d < 1e-4) n.x = ox - r; else { n.x = ox + (dx / d) * r; n.z = oz + (dz / d) * r; } }
      }
      n.z = MathUtils.clamp(n.z, LEDGE.z0 + 0.06, LEDGE.z1 - 0.04);
      moving = n.distanceTo(this.pos) > 1e-4 ? 1 : 0;
      this.pos.copy(n);
    }
    j.hunger = Math.max(0, j.hunger - 0.28 * dt);
    if (j.hunger <= 0) { this.startFaint(); this.leaveSewer(); return null; }
    const talking = !!this.menu?.open && this.menuOpen;
    this.sewer.update(dt, j.playtime, talking);
    this.mole.walk = MathUtils.damp(this.mole.walk, moving, 8, dt);
    this.mole.dig = MathUtils.damp(this.mole.dig, 0, 8, dt);
    this.mole.update(dt);
    this.mole.root.position.copy(this.pos);
    this.mole.root.rotation.set(0, this.yaw, 0);
    // camera: behind along the ledge, kept inside the barrel and off the water
    const cam = this.d.camera;
    const want = this.pos.clone().addScaledVector(fwd, -1.1).add(new Vector3(0, 0.5, 0));
    const off = new Vector3(0, want.y - SEWER.y, want.z - SEWER.z), dd = off.length();
    if (dd > SEWER.r - 0.12) { off.multiplyScalar((SEWER.r - 0.12) / dd); want.y = SEWER.y + off.y; want.z = SEWER.z + off.z; }
    want.x = MathUtils.clamp(want.x, SEWER.x0 + 0.1, SEWER.x1 - 0.1);
    cam.position.lerp(want, 1 - Math.exp(-dt * 6));
    cam.lookAt(this.pos.clone().addScaledVector(fwd, 0.7).add(new Vector3(0, 0.1, 0)));
    if (Math.abs(cam.fov - 58) > 0.1) { cam.fov = 58; cam.updateProjectionMatrix(); }
    this.mole.root.visible = cam.position.distanceTo(this.pos) > 0.3;
    this.light.intensity = 0.7; this.light.position.copy(cam.position).add(new Vector3(0, 0.1, 0));
    this.updateHud(0);
    const tgt = !j.story.mkt ? { pos: new Vector3(DOOR_X, LEDGE.y, LEDGE.z0), label: 'Market door' } : !j.story.duke ? { pos: new Vector3(DUKE_X, LEDGE.y, LEDGE.z0), label: 'The Duke' } : { pos: u.breach, label: 'Your tunnel' };
    this.d.hud.update(dt, cam, { stamina: j.stamina, staminaMax: 100, heading: this.yaw, target: tgt, birdPos: this.pos });
    if (u.t < 0.5) return null;
    // offer whichever is nearest
    const opts: Array<[number, number, string, () => void]> = [
      ...(this.sewer.court.visible ? [[DUKE_X, 0.7, j.story.duke ? 'Greet The Duke' : 'Talk to The Duke', () => this.openDuke()] as [number, number, string, () => void]] : []),
      [DOOR_X, 0.55, 'Knock on the market door', () => this.openMarket()],
      [u.breach.x, 0.45, 'Climb back into your tunnel', () => this.leaveSewer()],
    ];
    let best: (typeof opts)[number] | null = null;
    for (const o of opts) if (Math.abs(this.pos.x - o[0]) < o[1] && (!best || Math.abs(this.pos.x - o[0]) < Math.abs(this.pos.x - best[0]))) best = o;
    if (j.story.plans && !j.story.sunk && (!best || best[0] === u.breach.x)) { if (inp.action) this.sinkPlans(); return 'Drop the plans in the water'; }
    if (best) { if (inp.action) { best[3](); return null; } return best[2]; }
    return this.eatAction(inp.action);
  }

  private dukeCut() { return this.j.story.boss ? 1.1 : this.j.story.duke ? 1 : 0.7; }

  private showMenu(cls: string, title: string, html: string, onClick: (b: HTMLElement) => void) {
    this.menu?.root.remove();
    this.menu = new Screen(cls, `<div class="panel tall"><h2>${title}</h2><div class="body">${html}</div><button type="button" class="primary" data-a="back">Done</button></div>`);
    this.menu.root.onclick = (e) => {
      const el = e.target as HTMLElement;
      if (el.closest('[data-a="back"]')) { this.closeSell(); return; }
      const b = el.closest('button[data-x]') as HTMLElement | null;
      if (b && !(b as HTMLButtonElement).disabled) onClick(b);
    };
    this.menuOpen = true;
    this.d.input.setVisible(false);
    this.menu.show();
  }

  private openDuke() {
    const j = this.j, st = j.story;
    const first = !st.dukeMet;
    st.dukeMet = 1;
    if (j.chapter >= 4 && !st.boss && j.upgrades.burrow >= 4 && j.crew.length >= 3) {
      const refused = !!st.war;
      const say = (t: string) => this.d.hud.say(t, this.sewer.duke.root.position.clone().add(new Vector3(0, 0.3, 0)), 'The Duke');
      const html = () => refused ? `<p class="owner">"Still here, little digger? My guards watch every tunnel. You'll never touch this throne. Unless you'd like to pay after all?"</p>
        <p class="fine">Dig under the ledge below his throne, from your own tunnels: the spot glows red in Sense. Or buy him out. You have ${j.coins} Coins.</p>
        <button type="button" class="primary wide" data-x="buy" ${j.coins < 1500 ? 'disabled' : ''}>${j.coins < 1500 ? `Buy his tunnels: 1500 Coins (you need ${1500 - j.coins} more)` : 'Buy his tunnels: 1500 Coins'}</button>` : `<p class="owner">The Duke doesn't look up from his sardine tin.</p>
        <p class="owner">"A burrow with a <b>map room</b>, I hear. Diggers on the payroll. Hauls going up and down MY tunnels. That's not a little digger any more, that's <b>competition</b>."</p>
        <p class="owner">"So. Three in ten of every haul, from now on. Or you buy these tunnels off me, lock, stock and drainpipe, for <b>1500 Coins</b>."</p>
        <p class="fine">You have ${j.coins} Coins. Or you could refuse, and find out what's under his throne.</p>
        <button type="button" class="primary wide" data-x="buy" ${j.coins < 1500 ? 'disabled' : ''}>${j.coins < 1500 ? `Buy his tunnels: 1500 Coins (you need ${1500 - j.coins} more)` : 'Buy his tunnels: 1500 Coins'}</button>
        <button type="button" class="primary wide" data-x="war">Refuse</button>`;
      this.showMenu('moleduke', 'The Duke', html(), (b) => {
        if (b.dataset.x === 'buy' && j.coins >= 1500) {
          j.coins -= 1500; st.boss = 1; st.war = 1;
          this.d.hud.setCoins(j.coins, 0, true);
          this.closeSell();
          say('Fine. FINE. The tunnels are yours. I am retiring. To the seaside.');
          this.later(2500, () => { this.sewer.courtGone(false); this.d.hud.banner('You bought the Duke out', 'His tunnels are yours'); this.d.audio.play('levelup'); this.refreshStory(); });
          this.d.save();
        } else if (b.dataset.x === 'war') {
          st.war = 1;
          this.closeSell();
          say('Refuse? REFUSE? Guards, remember that face.');
          this.d.hud.banner('Refused The Duke', 'Dig under his throne');
          this.refreshStory();
          this.d.save();
        }
      });
      return;
    }
    if (st.duke) {
      this.showMenu('moleduke', 'The Duke', `<p class="owner">"Our little digger. Business good? Of course it is. You're under my protection."</p><p class="fine">You've paid your dues. Sell at the Animal Market at full rates.</p>`, () => {});
      return;
    }
    const lines = first
      ? `<p class="owner">The candle gutters. A large rat in a bottle-cap crown peers at you through a monocle.</p>
         <p class="owner">"Well, well. A <b>mole</b>. In <b>my</b> sewers. Every tunnel under Old Town pays the Duke, little one. Every worm, every coin."</p>
         <p class="owner">"My lads take three in ten from everything you sell at the Market. Or pay me <b>100 Coins</b>, once, and you dig in peace."</p>`
      : `<p class="owner">"Back already? Have you got my hundred?"</p>`;
    const render = () => `${lines}<p class="fine">You have ${j.coins} Coins.</p>
      <button type="button" class="primary wide" data-x="pay" ${j.coins < 100 ? 'disabled' : ''}>${j.coins < 100 ? `Pay 100 Coins (you need ${100 - j.coins} more)` : 'Pay 100 Coins'}</button>
      <button type="button" class="link" data-x="later">Not today</button>`;
    this.showMenu('moleduke', 'The Duke', render(), (b) => {
      if (b.dataset.x === 'later') { this.closeSell(); this.d.hud.say('Tick tock, little digger.', this.sewer.duke.root.position.clone().add(new Vector3(0, 0.3, 0)), 'The Duke'); return; }
      j.coins -= 100; st.duke = 1;
      this.d.hud.setCoins(j.coins, 0, true);
      this.d.audio.play('levelup');
      this.closeSell();
      this.d.hud.banner('Paid off The Duke', 'Full price at the Market');
      this.d.hud.say('A pleasure doing business. Dig in peace.', this.sewer.duke.root.position.clone().add(new Vector3(0, 0.3, 0)), 'The Duke');
      this.checkChapter();
    });
  }

  private openMarket() {
    const j = this.j, st = j.story;
    if (!st.mkt) { st.mkt = 1; this.d.audio.play('levelup'); this.d.hud.banner('The Animal Market', 'Found the way in'); this.later(1800, () => this.openMarket()); return; }
    const render = () => {
      const cut = this.dukeCut();
      const rows = Object.values(ITEMS).filter((d) => (d.kind === 'valuable' || d.kind === 'food') && count(j.items, d.id) > 0).map((d) => {
        const price = Math.max(1, Math.round(d.price * (d.kind === 'valuable' ? 0.9 : 1) * cut));
        return `<div class="up"><div><b>${d.icon} ${esc(d.name)}</b><span>${d.rarity} · you have ${count(j.items, d.id)}</span></div><button type="button" data-x="${d.id}">${price}</button></div>`;
      }).join('');
      return `<p class="owner">A mouse in a waistcoat opens the door a crack, sniffs you, and waves you through. Lanterns, stalls of bottle caps and buttons, a toad weighing seeds. Gus the toad runs the buying counter.</p>
        <p class="fine">Gus pays 90% of value for valuables and full price for food${cut < 1 ? '. <b>The Duke\'s rats take 30%</b> of every sale until you pay him off' : ''}.</p>
        ${rows || '<p class="fine">Nothing to sell. Bring finds, or food from the farmers\' market.</p>'}
        ${this.hireHtml()}`;
    };
    this.showMenu('molemarket', 'The Animal Market', render(), (b) => {
      if (b.dataset.x!.startsWith('hire:')) { this.hire(b.dataset.x!.slice(5)); this.menu!.q('.body').innerHTML = render(); return; }
      const d = ITEMS[b.dataset.x!];
      if (!d || !count(j.items, d.id)) return;
      const price = Math.max(1, Math.round(d.price * (d.kind === 'valuable' ? 0.9 : 1) * this.dukeCut()));
      add(j.items, d.id, -1); this.earn(price);
      this.d.audio.play('coin');
      this.d.hud.setCoins(j.coins, 0, true);
      this.d.save();
      this.menu!.q('.body').innerHTML = render();
    });
    this.checkChapter();
  }

  // ------------------------------------------------------------------ upgrades, reputation, crew, burrow (M3)
  /** Coins from a sale or a theft: they also build your name in the Animal Market. */
  private earn(n: number) {
    this.j.coins += n;
    this.j.story.rep = (this.j.story.rep ?? 0) + n;
  }
  private lampI() { return this.j.upgrades.lamp ? 4.6 : 3.2; }
  private pantryCap() { return this.j.upgrades.burrow >= 4 ? 24 : 12; }
  private carrying() { return Object.entries(this.j.items).reduce((a, [k, n]) => a + (ITEMS[k]?.kind === 'valuable' ? n : 0), 0); }

  /** Make the world match what's been bought: gear on the mole, lamp, burrow rooms, pantry, haul and crew. */
  applyUpgrades() {
    const j = this.j, u = j.upgrades, st = j.story;
    this.mole.setGear(u.lamp, u.pack);
    if (!this.up && !this.down) this.light.intensity = this.lampI();
    this.light.distance = u.lamp ? 9 : 6;
    this.burrow.build(u.burrow, (n) => !!st[`rm${n}`], (n) => { st[`rm${n}`] = 1; });
    this.burrow.setPantry(st.pantry ?? 0);
    this.burrow.setHaul(Object.values(j.haul).reduce((a, n) => a + n, 0));
    this.burrow.setCrew(j.crew);
  }

  /** End of a shift: pay wages (Coins and a worm each), and the diggers bring a haul home. */
  private tickCrew() {
    const j = this.j, st = j.story;
    const n = Math.floor(j.playtime / SHIFT);
    if (n <= (st.shift ?? 0)) return;
    st.shift = n;
    if (!j.crew.length) return;
    let paid = 0, got = 0, hungry = 0;
    const quit: Digger[] = [];
    for (const d of j.crew) {
      if (!d.site) { d.happy = Math.min(100, d.happy + 5); continue; }
      if (j.coins >= d.wage) { j.coins -= d.wage; paid += d.wage; d.happy = Math.min(100, d.happy + 3); } else d.happy -= 25;
      if ((st.pantry ?? 0) > 0) { st.pantry--; d.happy = Math.min(100, d.happy + 2); } else { d.happy -= 12; hungry++; }
      for (const id of haul(d, j.upgrades.crewT, n)) { add(j.haul, id, 1); got++; }
      if (d.happy <= 0) quit.push(d);
    }
    for (const d of quit) j.crew = j.crew.filter((x) => x !== d);
    this.d.hud.setCoins(j.coins, 0, true);
    this.burrow.setPantry(st.pantry ?? 0);
    this.burrow.setHaul(Object.values(j.haul).reduce((a, k) => a + k, 0));
    this.burrow.setCrew(j.crew);
    if (quit.length) { this.d.hud.banner(`${quit.map((d) => d.name).join(' and ')} quit`, 'Unpaid and hungry'); this.d.audio.play('drop'); }
    else if (got || paid) this.d.hud.toast(`Shift over: ${got} finds waiting at the nest · wages ${paid} Coins${hungry ? ` · ${hungry} went without a worm` : ''}`);
    if (j.chapter === 3) this.d.hud.goal(this.goal());
  }

  private collectHaul() {
    const j = this.j, list = Object.entries(j.haul).filter(([, n]) => n > 0);
    for (const [k, n] of list) add(j.items, k, n);
    j.haul = {};
    j.story.hauls = (j.story.hauls ?? 0) + 1;
    this.burrow.setHaul(0);
    this.d.hud.toast(`Collected: ${list.map(([k, n]) => `${ITEMS[k].icon}×${n}`).join('  ')}`);
    this.d.audio.play('coin');
    this.checkChapter();
    this.d.hud.goal(this.goal());
    this.d.save();
  }

  /** The crew board (the map table once the HQ is dug): send diggers to sites, or let them go. */
  private openCrew() {
    const j = this.j;
    const render = () => {
      const room = crewRoom(j);
      const cards = j.crew.map((d) => {
        const sites = [{ id: '', name: 'Rest' }, ...SITES.filter((x) => j.upgrades.crewT >= x.tier)];
        const mood = d.happy > 70 ? 'Happy' : d.happy > 40 ? 'Fine' : d.happy > 20 ? 'Grumbling' : 'About to quit';
        return `<div class="up crewcard"><div><b>${esc(d.name)}</b><span>Dig ${stars(d.dig)} · Nose ${stars(d.nose)}</span><span>${esc(d.trait)}: ${esc(DIG_TRAITS[d.trait])}</span><span>Wage ${d.wage} Coins + a worm a shift · ${mood}</span>
          <div class="sites">${sites.map((x) => `<button type="button" data-x="site:${d.id}:${x.id}" class="${d.site === x.id ? 'on' : ''}">${esc(x.name)}</button>`).join('')}<button type="button" class="link" data-x="fire:${d.id}">Let go</button></div></div></div>`;
      }).join('');
      const next = (SHIFT - (j.playtime % SHIFT)) | 0;
      return `<p class="fine">Shifts end every ${Math.round(SHIFT / 60 * 10) / 10} minutes of play (next in ${next} s). Diggers want their wage and a worm from the pantry (${j.story.pantry ?? 0} stored). Hauls pile up by your nest.</p>
        ${cards || '<p class="fine">No diggers yet. Hire them at the Animal Market, behind the door in the sewer.</p>'}
        <p class="fine">${j.crew.length}/${room} bunks${room < 6 && j.upgrades.crewT ? ' · dig the Burrow HQ for 6' : ''}${j.upgrades.crewT < 3 ? ' · Tunnel maps open the deep clay' : ''}</p>`;
    };
    this.showMenu('molecrew', j.upgrades.burrow >= 4 ? 'The map room' : 'Crew board', render(), (b) => {
      const [kind, id, site] = b.dataset.x!.split(':');
      if (kind === 'fire' && b.dataset.armed !== '1') { b.dataset.armed = '1'; b.textContent = 'Tap again'; return; }
      const d = j.crew.find((x) => x.id === id);
      if (!d) return;
      if (kind === 'site') { d.site = site; this.d.audio.play('ui'); }
      if (kind === 'fire') { j.crew = j.crew.filter((x) => x !== d); this.d.hud.toast(`${d.name} packs up and waddles off`); }
      this.burrow.setCrew(j.crew);
      this.menu!.q('.body').innerHTML = render();
    });
  }

  /** Candidates on Gus's notice board: three a shift, never someone already hired. */
  private candidates() {
    const st = this.j.story, out: Digger[] = [];
    for (let k = 0; out.length < 3 && k < 12; k++) {
      const c = digCandidate((st.shift ?? 0) * 3 + k + 1);
      if (!this.j.crew.some((d) => d.id === c.id) && !(st[`hired_${c.id}`])) out.push(c);
    }
    return out;
  }

  private hireHtml() {
    const j = this.j;
    if (j.upgrades.crewT < 1) return j.chapter >= 3 ? '<p class="fine">A notice board by the door: <i>Diggers for hire</i>. Buy the Hiring notice (Upgrades → Crew) to post a job.</p>' : '';
    const full = j.crew.length >= crewRoom(j);
    return `<h3>Diggers for hire</h3>${this.candidates().map((c) => `<div class="up"><div><b>${esc(c.name)}</b><span>Dig ${stars(c.dig)} · Nose ${stars(c.nose)}</span><span>${esc(c.trait)} · wage ${c.wage} a shift</span></div><button type="button" data-x="hire:${c.id}" class="nocoin" ${full ? 'disabled' : ''}>Hire</button></div>`).join('')}
      <p class="fine">${full ? `No bunks free (${j.crew.length}/${crewRoom(j)}).` : `${j.crew.length}/${crewRoom(j)} bunks.`} New faces each shift.</p>`;
  }

  private hire(id: string) {
    const j = this.j, c = this.candidates().find((x) => x.id === id);
    if (!c || j.crew.length >= crewRoom(j)) return;
    c.site = 'square';
    j.crew.push(c);
    j.story[`hired_${c.id}`] = 1;
    this.burrow.setCrew(j.crew);
    this.d.compile?.();
    this.d.audio.play('levelup');
    this.d.hud.toast(`${c.name} signs on and heads off to dig under the square`);
    this.checkChapter();
    this.d.save();
  }

  // ------------------------------------------------------------------ rail cart
  private startRide(dir: 1 | -1) {
    this.ride = { t: dir > 0 ? 0 : 1, dir };
    document.body.classList.add('mole-ride');
    for (const g of this.glows) g.sprite.visible = false;
    this.d.audio.play('ui');
    this.d.hud.toast(dir > 0 ? 'Hold on to your hat' : 'Home we go');
  }

  private updateRide(dt: number): string | null {
    const r = this.ride!, B = this.burrow, { yaw, pitch, d } = B.railDir();
    r.t = MathUtils.clamp(r.t + r.dir * dt / 5.5, 0, 1);
    const e = r.t * r.t * (3 - 2 * r.t);
    this.pos.copy(B.railA).lerp(B.railB, e);
    B.cart.position.copy(this.pos).add(new Vector3(0, -0.21 * 1.15 + 0.012, 0));
    this.mole.root.position.copy(B.cart.position).add(new Vector3(0, 0.03, 0));
    this.mole.root.rotation.set(-pitch * r.dir, r.dir > 0 ? yaw : yaw + Math.PI, 0, 'YXZ');
    this.mole.dig = 0; this.mole.walk = 0; this.mole.update(dt);
    const fwd = d.clone().multiplyScalar(r.dir);
    const cam = this.d.camera;
    cam.position.copy(this.pos).addScaledVector(fwd, -0.7).add(new Vector3(0, 0.2, 0));
    cam.lookAt(this.pos.clone().addScaledVector(fwd, 0.6));
    this.light.position.copy(cam.position).addScaledVector(fwd, 0.2);
    this.d.hud.update(dt, cam, { stamina: this.j.stamina, staminaMax: 100, heading: this.yaw, target: null, birdPos: this.pos });
    if ((r.dir > 0 && r.t >= 1) || (r.dir < 0 && r.t <= 0)) {
      this.ride = null;
      document.body.classList.remove('mole-ride');
      this.j.story.cartAt = r.dir > 0 ? 1 : 0;
      this.yaw = r.dir > 0 ? yaw : yaw + Math.PI; this.pitch = 0;
      this.pos.addScaledVector(fwd, 0.15);
      const back = new Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      this.trail = this.trail.map((_, i) => { const p = this.pos.clone().addScaledVector(back, i * 0.03); return this.soil.open(p, 0.03) ? p : this.pos.clone(); });
      this.d.audio.play('drop');
      // the line ends at the sewer wall: straight through into the sewer
      if (r.dir > 0) this.enterSewer(this.pos.clone().addScaledVector(fwd, 0.3));
    }
    return null;
  }

  // ------------------------------------------------------------------ upgrade screen
  /** The mole's Upgrades screen (game.ts owns the Screen; this fills it). */
  renderUpgrades(s: Screen, onBuy: () => void) {
    const j = this.j;
    const render = () => {
      const tabs = MOLE_TRACKS.map((tr, i) => {
        const n = moleNext(j, tr), dot = n < 5 && moleCanBuy(j, tr, n);
        return `<button type="button" data-tab="${i}" class="${i === this.upTab ? 'on' : ''}">${tr.icon} ${tr.name}${dot ? '<b class="dot"></b>' : ''}</button>`;
      }).join('');
      const tr = MOLE_TRACKS[this.upTab], n = moleNext(j, tr);
      const rows = tr.tiers.map((t, i) => {
        const have = moleOwned(j, t), why = have ? null : moleBlocker(j, tr, i);
        const right = have ? '<em>Owned</em>' : why ? `<em class="lock">🔒 ${esc(why)}</em>` : `<button type="button" data-tier="${i}" ${j.coins < t.cost ? 'disabled' : ''}>${t.cost}</button>`;
        return `<div class="up tier${have ? ' have' : ''}${i === n ? ' next' : ''}"><div><b><small>${i + 1}</small> ${esc(t.name)}</b><span>${esc(t.what)}</span></div>${right}</div>`;
      }).join('');
      const rep = j.story.rep ?? 0, lvl = repLevel(rep), nxt = REP_LEVELS[lvl];
      s.q('.body').innerHTML = `<p class="coins">You have <b>${j.coins}</b> Coins · reputation <b>${REP_LEVELS[lvl - 1].name}</b>${nxt ? ` <small>(${Math.floor(rep)}/${nxt.at})</small>` : ''}</p><div class="tabs">${tabs}</div>${rows}
        ${tr.id === 'crew' && j.crew.length ? `<p class="fine">${j.crew.length} digger${j.crew.length > 1 ? 's' : ''} on the payroll. Manage them at the ${j.upgrades.burrow >= 4 ? 'map table in the HQ' : 'crew board in your nest'}.</p>` : ''}
        <p class="fine">Each tier needs the reputation of its number. Selling and stealing build your name.</p>`;
    };
    s.root.onclick = (e) => {
      const el = e.target as HTMLElement;
      const tab = el.closest('button[data-tab]') as HTMLButtonElement | null;
      if (tab) { this.upTab = Number(tab.dataset.tab); this.d.audio.play('ui'); render(); return; }
      const b = el.closest('button[data-tier]') as HTMLButtonElement | null;
      if (!b) return;
      const tr = MOLE_TRACKS[this.upTab], i = Number(b.dataset.tier), t = tr.tiers[i];
      if (!moleCanBuy(j, tr, i)) return;
      j.coins -= t.cost;
      for (const [k, v] of Object.entries(t.sets)) (j.upgrades as any)[k] = Math.max((j.upgrades as any)[k] ?? 0, v as number);
      j.story.ups = (j.story.ups ?? 0) + 1;
      this.applyUpgrades();
      this.d.compile?.();
      this.d.audio.play('levelup');
      this.d.hud.banner(t.name, `${tr.name} · tier ${i + 1}`);
      this.d.hud.setCoins(j.coins, 0, true);
      this.checkChapter();
      this.d.hud.goal(this.goal());
      onBuy();
      render();
    };
    render();
  }

  // ------------------------------------------------------------------ chapters 4-5: the Duke's tunnels, Greyline (M4)
  private pulledCount() { const b = this.j.story.stakesP ?? 0; return STAKES.reduce((n, _, i) => n + ((b >> i) & 1), 0); }

  /** Rebuild the red Sense glows and stake visibility from the story flags. */
  private refreshStory() {
    const st = this.j.story;
    for (const sp of this.storyGlows) this.d.scene.remove(sp);
    this.storyGlows = [];
    const glow = (p: Vector3, size: number) => { const sp = new Sprite(this.glowMats.red ??= this.glowMat('red')); sp.renderOrder = 9; sp.scale.setScalar(size); sp.position.copy(p); sp.visible = false; this.d.scene.add(sp); this.storyGlows.push(sp); };
    if (st.war && !st.boss) glow(DUKE_UNDER, 1.4);
    if (st.report) STAKES.forEach(([x, z], i) => { if (!((st.stakesP ?? 0) & (1 << i))) glow(new Vector3(x, G - 1.4, z), 1.6); });
    if (st.gv && !st.plans) glow(VAULT, 2.2);
    this.grey.setStakes(st.stakesP ?? 0, !!st.report);
  }

  /** Story checks while digging: the throne collapse, the crew's news, finding stakes. */
  private storyTick(dt: number) {
    const j = this.j, st = j.story;
    if (st.war && !st.boss && this.pos.distanceTo(DUKE_UNDER) < 0.65) { this.startCollapse(); return; }
    if (st.boss && !st.report) {
      st.reportT = (st.reportT ?? 0) + dt;
      if (st.reportT > 6) {
        st.report = 1;
        const who = j.crew[0]?.name ?? 'Clod';
        this.d.hud.banner('News from the crew', 'Greyline survey stakes');
        this.d.hud.say(`Boss! Humans in hard hats are hammering steel spikes into the ground all over Old Town. Greyline, it says.`, this.pos.clone().add(new Vector3(0, 0.3, 0)), who);
        this.d.audio.play('levelup');
        this.refreshStory();
        this.d.hud.goal(this.goal());
        this.d.save();
      }
    }
    if (st.report && !st.stakeSeen) {
      for (const [x, z] of STAKES) if (Math.hypot(this.pos.x - x, this.pos.z - z) < 1.4 && this.pos.y < G - 0.4) { st.stakeSeen = 1; this.d.hud.toast('A steel stake, driven deep. Greyline Survey · DO NOT REMOVE'); this.checkChapter(); break; }
    }
    this.goalT += dt;
    if (this.goalT > 1 && j.chapter >= 4) { this.goalT = 0; this.d.hud.goal(this.goal(), false); }
  }

  private startCollapse() {
    const st = this.j.story;
    this.cine = { t: 0 };
    this.sewer.setActive(true);
    this.soil.root.visible = false; this.burrow.root.visible = false; this.mole.root.visible = false;
    for (const g of this.glows) { g.sprite.visible = false; if (g.mesh) g.mesh.visible = false; }
    for (const sp of this.storyGlows) sp.visible = false;
    document.body.classList.add('mole-ride', 'mole-cine');
    st.collapse = 1;
    this.d.audio.play('bump');
    const cam = this.d.camera;
    cam.position.set(DUKE_X - 1.8, LEDGE.y + 0.4, LEDGE.z0 + 0.3);
    cam.lookAt(DUKE_X, LEDGE.y + 0.05, LEDGE.z0 + 0.2);
    this.light.intensity = 0.4; this.light.position.copy(cam.position);
  }

  private updateCine(dt: number): string | null {
    const c = this.cine!, st = this.j.story, cam = this.d.camera;
    c.t += dt;
    const k = MathUtils.clamp((c.t - 1.4) / 2.4, 0, 1);
    if (c.t < 4.2) this.sewer.sinkCourt(k);
    this.sewer.update(dt, this.j.playtime, c.t < 1.4);
    if (c.t - dt < 0.3 && c.t >= 0.3) this.d.hud.say('What is that scratching? Guards!', new Vector3(DUKE_X, LEDGE.y + 0.4, LEDGE.z0), 'The Duke');
    if (c.t - dt < 2.0 && c.t >= 2.0) { this.d.hud.say('My THRONE! Noooo!', new Vector3(DUKE_X, LEDGE.y + 0.2, LEDGE.z0 + 0.4), 'The Duke'); this.d.audio.play('drop'); }
    const shake = k > 0 && k < 1 ? 0.012 : 0;
    cam.position.set(DUKE_X - 1.8 + (Math.random() - 0.5) * shake, LEDGE.y + 0.4 + (Math.random() - 0.5) * shake, LEDGE.z0 + 0.3);
    cam.lookAt(DUKE_X + k * 0.45, LEDGE.y + 0.05 - k * 0.15, LEDGE.z0 + 0.2 + k * 0.3);
    this.light.position.copy(cam.position).add(new Vector3(0, 0.15, 0)); this.light.intensity = 2.2;
    this.d.hud.update(dt, cam, { stamina: this.j.stamina, staminaMax: 100, heading: this.yaw, target: null, birdPos: this.pos });
    if (c.t > 5.2) {
      this.cine = null;
      st.boss = 1;
      this.sewer.courtGone(true);
      this.sewer.setActive(false);
      this.soil.root.visible = true; this.burrow.root.visible = true; this.mole.root.visible = true;
      document.body.classList.remove('mole-ride', 'mole-cine');
      this.light.intensity = this.lampI();
      cam.position.copy(this.trail[Math.min(this.trail.length - 1, 20)]).add(new Vector3(0, 0.1, 0));
      this.d.hud.banner('The Duke is sunk', 'His tunnels are yours');
      this.d.audio.play('levelup');
      this.refreshStory();
      this.d.hud.goal(this.goal());
      this.d.save();
    }
    return null;
  }

  private updatePull(dt: number): string | null {
    const p = this.pulling!, j = this.j, st = j.story;
    p.t += dt;
    this.grey.sinkStake(p.i, Math.min(1, p.t / 1.6));
    this.mole.dig = 1; this.mole.update(dt);
    this.d.hud.update(dt, this.d.camera, { stamina: j.stamina, staminaMax: 100, heading: this.yaw, target: null, birdPos: this.pos });
    if (p.t >= 1.6) {
      this.pulling = null;
      st.stakesP = (st.stakesP ?? 0) | (1 << p.i);
      st.stakeSeen = 1;
      const n = this.pulledCount();
      this.d.audio.play('coin');
      this.d.hud.toast(`Pulled a survey stake (${n}/${STAKES.length}). Greyline won't know where anything goes`);
      j.story.rep = (j.story.rep ?? 0) + 40;
      j.coins += 80; this.d.hud.setCoins(j.coins, 0, true);
      if (n >= STAKES.length && !st.gv) {
        st.gv = 1;
        this.grey.openVault(this.soil, true);
        this.later(1200, () => { this.d.hud.banner('Every stake is gone', "Now for Greyline's plans"); this.d.audio.play('levelup'); if (j.upgrades.claws < 2) this.later(3000, () => this.d.hud.toast("Greyline's basement is inside a stone foundation: you'll need Diamond-edge claws (Upgrades → Body)")); });
      }
      this.refreshStory();
      this.checkChapter();
      this.d.hud.goal(this.goal());
      this.d.save();
    }
    return null;
  }

  /** Story actions in the tunnels: pull a stake, take the plans. */
  private storyAction(pressed: boolean): string | null {
    const st = this.j.story;
    if (st.report) for (let i = 0; i < STAKES.length; i++) {
      const [x, z] = STAKES[i];
      if ((st.stakesP ?? 0) & (1 << i)) continue;
      if (Math.hypot(this.pos.x - x, this.pos.z - z) < 0.5 && this.pos.y > STAKE_Y0 - 0.25 && this.pos.y < G - 0.4) {
        if (pressed) { this.pulling = { i, t: 0 }; this.d.audio.play('bump'); }
        return 'Pull out the survey stake';
      }
    }
    if (st.gv && !st.plans && this.pos.distanceTo(VAULT) < 1.1) {
      if (pressed) {
        st.plans = 1;
        this.grey.plansTaken();
        this.refreshStory();
        this.d.hud.banner("Greyline's plans", 'Old Town Mall & Parking');
        this.d.audio.play('levelup');
        this.d.hud.goal(this.goal());
        this.d.save();
      }
      return 'Take the Greyline plans';
    }
    return null;
  }

  /** In the sewer with the plans: let the water have them. The mole's ending. */
  private sinkPlans() {
    const j = this.j, st = j.story;
    st.sunk = 1;
    j.chapter = 6;
    this.d.audio.play('drop');
    this.d.hud.banner('The plans are gone', 'Greyline gives up on Old Town');
    this.d.save();
    this.later(2600, () => this.showEnding());
  }

  private showEnding() {
    const j = this.j;
    j.story.endSeen = 1;
    this.showMenu('moleend', 'The mole of Old Town', `
      <p class="owner">The drawing tube bobbed twice, turned slowly, and went off down the old sewer toward the sea. Greyline's surveyors came back on Monday to find no stakes, no plans, and a square that seemed to have quietly moved twenty centimetres to the left.</p>
      <p>By the end of the month the mall was "under review". By the end of the year nobody at Greyline would say the words Old Town out loud.</p>
      <p>Underneath, the market goes on. The diggers dig. Biscuit's runner rattles down the speaking tube twice a day. And every rat in the sewers knows whose tunnels these are.</p>
      <h3>${esc(j.name)}'s story</h3>
      <p class="fine">${Math.floor(j.story.dug ?? 0)} m dug · ${j.story.worms ?? 0} worms eaten · ${j.crew.length} diggers · reputation ${REP_LEVELS[repLevel(j.story.rep ?? 0) - 1].name} · ${Math.round(j.playtime / 60)} minutes underground</p>
      <p class="fine">The dog's story is still to come. Free digging continues: max every upgrade, grow the crew and find every Treasure.</p>`, () => {});
    const done = this.menu!.q('[data-a="back"]');
    done.textContent = 'Keep digging';
  }

  goal(): string {
    const j = this.j, st = j.story;
    if (j.chapter === 1) {
      if ((st.dug ?? 0) < 8) return `Hold Dig to tunnel. Drag to steer (${Math.floor(st.dug ?? 0)}/8 m)`;
      if ((st.worms ?? 0) < 5) return `Tap Sense to feel for worms, then dig to them (${st.worms ?? 0}/5)`;
      if (!st.sold) return Object.entries(j.items).some(([k, n]) => n > 0 && ITEMS[k]?.kind === 'valuable') ? "Sell a find at Biscuit's cellar, under the pawn shop (east)" : 'Dig up something shiny: gold glows when you Sense';
    }
    if (!st.popped) return 'Follow the footsteps (green when you Sense) to the market in the square, and pop up under a stall';
    if ((st.stolen ?? 0) < 3) return `Steal from the market without being seen (${st.stolen ?? 0}/3). Stay under the cloth, watch the boots`;
    if (j.chapter === 2) {
      if (!st.sewer) return 'Tap Sense and listen for running water (blue). Dig down to the old sewer line';
      if (!st.mkt) return `Find the Animal Market door in the sewer: follow the lantern light ${(st.bwx ?? 0) < DOOR_X ? 'east' : 'west'}`;
      if (!st.duke) return (st.dukeMet ? 'Pay The Duke his 100 Coins' : 'Someone is holding court in the sewer, under the candle. Go and see') + ` (${this.down ? (this.pos.x > DUKE_X ? 'west' : 'east') : 'west of the market door'})`;
    }
    if (j.chapter === 3) {
      if (j.upgrades.burrow < 1) return 'Open the menu, Upgrades → Burrow, and dig a pantry';
      if ((st.stored ?? 0) < 3) return `Eat until you're full: then worms go to the pantry (${st.stored ?? 0}/3 stored)`;
      if (j.upgrades.crewT < 1) return 'Buy the Hiring notice (Upgrades → Crew) so you can hire diggers';
      if (!j.crew.length) return 'Hire a digger at the Animal Market, through the door in the sewer';
      if (Object.keys(j.haul).length) return "Collect your crew's haul at the nest";
      return `Your digger is out under the square. The haul comes home when the shift ends (${(SHIFT - (j.playtime % SHIFT)) | 0} s)`;
    }
    if (j.chapter === 4) {
      if (!st.boss) {
        if (j.upgrades.burrow < 4 || j.crew.length < 3) return `Become a real boss: dig the Burrow HQ${j.upgrades.burrow >= 4 ? ' ✓' : ''} and hire 3 diggers (${Math.min(3, j.crew.length)}/3)`;
        if (!st.war) return 'The Duke has heard about your crew. Go and see him in the sewer';
        return "Dig under The Duke's throne from below. The spot glows red in Sense";
      }
      if (!st.report) return 'The tunnels are yours. Your crew have news';
      return 'Your crew saw humans hammering steel stakes into the ground. Find one (red in Sense)';
    }
    if (j.chapter === 5) {
      const n = this.pulledCount();
      if (n < STAKES.length) return `Pull up Greyline's survey stakes (${n}/${STAKES.length}). They glow red in Sense`;
      if (!st.plans) return j.upgrades.claws < 2 ? "Greyline's site office is the plain house at the north end of the west row. Its foundation needs Diamond-edge claws" : "Dig into the basement under Greyline's site office (west row, north end) and take the plans";
      if (!st.sunk) return 'Take the plans down to the sewer and drop them in the water';
    }
    if (j.chapter >= 6) return 'Free digging: max every upgrade, grow the crew and find every Treasure';
    return `Chapter 4 arrives in the next update. ${j.upgrades.burrow >= 4 ? 'Grow the crew and keep selling' : 'Grow the crew, dig the HQ and keep selling'}`;
  }

  private checkChapter() {
    const j = this.j, st = j.story;
    if (j.chapter === 4 && st.boss && st.stakeSeen) {
      j.chapter = 5;
      this.later(1800, () => { this.d.hud.banner('Chapter 4 complete', 'The boss'); this.d.audio.play('levelup'); this.d.hud.goal(this.goal()); });
      this.d.save();
    }
    if (j.chapter === 3 && j.upgrades.burrow >= 1 && (st.stored ?? 0) >= 3 && j.crew.length && (st.hauls ?? 0) >= 1) {
      j.chapter = 4;
      this.later(1800, () => { this.d.hud.banner('Chapter 3 complete', 'Going pro'); this.d.audio.play('levelup'); this.d.hud.goal(this.goal()); });
      this.d.save();
    }
    if (j.chapter === 2 && st.popped && (st.stolen ?? 0) >= 3 && st.sewer && st.mkt && st.duke) {
      j.chapter = 3;
      this.later(2600, () => { this.d.hud.banner('Chapter 2 complete', 'Under the streets'); this.d.audio.play('levelup'); this.d.hud.goal(this.goal()); });
      this.d.save();
    }
    if (j.chapter === 1 && (st.dug ?? 0) >= 8 && (st.worms ?? 0) >= 5 && st.sold) {
      j.chapter = 2;
      this.d.hud.banner('Chapter 1 complete', 'Nobody no more');
      this.d.audio.play('levelup');
      this.d.save();
    }
  }

  private openSell(runner = false) {
    const j = this.j;
    this.sell ??= new Screen('molesell', `<div class="panel tall"><h2>Biscuit's cellar hatch</h2><div class="body"></div><button type="button" class="primary" data-a="back">Done</button></div>`);
    const s = this.sell;
    s.q('h2').textContent = runner ? "Biscuit's runner" : "Biscuit's cellar hatch";
    const hello = runner
      ? `<p class="owner">You tug the speaking tube. A distant purr echoes down: <b>"Send it up, little partner."</b> A string basket comes rattling down the pipe.</p>`
      : `<p class="owner">The hatch creaks open. <b>Biscuit</b> peers down. "A mole. With pockets. How enterprising."</p>`;
    const rate = () => 0.6 + 0.4 * Math.min(100, j.story.biscuit ?? 0) / 100;
    const render = () => {
      const vals = Object.values(ITEMS).filter((d) => d.kind === 'valuable' && count(j.items, d.id) > 0);
      s.q('.body').innerHTML = `${hello}
        <p class="fine">Biscuit pays ${Math.round(rate() * 100)}% of value · reputation ${Math.round(j.story.biscuit ?? 0)}/100</p>
        ${vals.map((d) => `<div class="up"><div><b>${d.icon} ${esc(d.name)}</b><span>${d.rarity} · you have ${count(j.items, d.id)}</span></div><button type="button" data-s="${d.id}">${Math.round(d.price * rate())}</button></div>`).join('') || '<p class="fine">Nothing left to sell.</p>'}`;
    };
    s.root.onclick = (e) => {
      const el = e.target as HTMLElement;
      if (el.closest('[data-a="back"]')) { this.closeSell(); return; }
      const b = el.closest('button[data-s]') as HTMLButtonElement | null;
      if (!b) return;
      const d = ITEMS[b.dataset.s!];
      if (!count(j.items, d.id)) return;
      const price = Math.round(d.price * rate());
      add(j.items, d.id, -1);
      this.earn(price);
      j.story.biscuit = Math.min(100, (j.story.biscuit ?? 0) + (d.rarity === 'Common' ? 2 : d.rarity === 'Uncommon' ? 5 : 12));
      j.story.sold = 1;
      this.d.audio.play('coin');
      this.d.hud.setCoins(j.coins, 0, true);
      this.checkChapter();
      this.d.save();
      render();
    };
    render();
    this.menuOpen = true;
    this.d.input.setVisible(false);
    s.show();
  }

  closeSell() {
    this.sell?.hide();
    this.menu?.hide();
    this.menuOpen = false;
    this.d.input.setVisible(true);
    this.d.hud.goal(this.goal());
    this.d.save();
  }

  // ------------------------------------------------------------------ fainting
  private startFaint() {
    this.fainting = 0.001;
    // the penalty lands now, so a reload mid-faint can't dodge it: keep half of each stack, rounded up
    const j = this.j;
    for (const k of Object.keys(j.items)) if (ITEMS[k]?.kind === 'valuable') j.items[k] = Math.ceil(j.items[k] / 2);
    this.d.hud.banner('You fainted from hunger', 'You wake up in your nest');
    this.d.audio.play('drop');
  }
  private updateFaint(dt: number) {
    this.fainting += dt;
    this.d.camera.position.y -= dt * 0.05;
    if (this.fainting > 2.5) {
      const j = this.j;
      j.hunger = 50; j.stamina = 100;
      this.pos.copy(HOME).add(new Vector3(0, 0, 0.6));
      this.yaw = Math.PI; this.pitch = 0;
      this.trail = this.trail.map((_, i) => this.pos.clone().add(new Vector3(0, 0, i * 0.03)));
      this.d.camera.position.copy(this.trail[20]).add(new Vector3(0, 0.12, 0));
      this.fainting = 0;
      this.d.save();
    }
  }
}
