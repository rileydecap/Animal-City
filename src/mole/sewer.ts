// @ts-nocheck -- TSL node typings are stricter than the runtime here
// The old sewer line under Old Town (Phase 3, M2b): a Victorian brick barrel
// running east-west, a slow channel of water between two stone ledges, iron
// pipes, daylight falling through street grates, The Duke holding court on a
// sardine-tin throne, and the hidden door of the Animal Market.
import { Group, Mesh, Vector3, MathUtils, CylinderGeometry, BoxGeometry, PlaneGeometry, CircleGeometry, SphereGeometry, TorusGeometry, CanvasTexture, SRGBColorSpace, MeshStandardNodeMaterial, MeshPhysicalNodeMaterial, MeshBasicNodeMaterial, PointLight, AdditiveBlending, DoubleSide, BackSide } from 'three/webgpu';
import { positionWorld, positionLocal, mx_noise_float, mix, color, vec3, float, floor, fract, smoothstep, atan, time, sin, uv, texture, abs } from 'three/tsl';
import { Rat } from '../animals/rat';
import { makeCritter, type Critter } from '../game/critters';

export const SEWER = { x0: -26, x1: 26, z: -128, y: 2.4 - 3.3, r: 1.0 };
/** The walkway: the north ledge, its top height and the strip the mole may use. */
export const LEDGE = { y: SEWER.y - 0.45, z0: SEWER.z - 0.84, z1: SEWER.z - 0.6 };
export const DUKE_X = 0;
export const DOOR_X = 17;
const GRATES = [-13, 9];

/** Distance from the sewer's axis (in the y-z plane), or Infinity outside its length. */
export function sewerDist(p: Vector3) {
  if (p.x < SEWER.x0 || p.x > SEWER.x1) return Infinity;
  return Math.hypot(p.y - SEWER.y, p.z - SEWER.z);
}

export class Sewer {
  readonly root = new Group();
  readonly duke: Rat;
  private guards: Rat[] = [];
  /** The Duke's court (throne, candle, guards): it can collapse into the channel. */
  readonly court = new Group();
  private pivot = new Vector3(DUKE_X, LEDGE.y, LEDGE.z1);
  private courtLight: PointLight | null = null;
  private hole: Mesh | null = null;
  private doorman: Critter;
  private lights: PointLight[] = [];
  /** Lights live outside root so hiding the sewer never changes the scene's light count. */
  readonly lightRoot = new Group();
  private breach = new Group();
  private mats: any[] = [];

  constructor() {
    const S = SEWER, L = S.x1 - S.x0, cx = (S.x0 + S.x1) / 2;
    // ---- the brick barrel: header bond along the length, lime bleeding from the joints, wet and green near the water
    const brick = new MeshStandardNodeMaterial({ side: BackSide });
    const p = positionWorld, a = atan(p.y.sub(S.y), p.z.sub(S.z)), s = a.mul(S.r);
    const row = s.div(0.075), rowI = floor(row), col = p.x.div(0.23).add(fract(rowI.mul(0.5)));
    const mortar = smoothstep(0.09, 0.03, fract(row)).max(smoothstep(0.04, 0.01, fract(col))).max(smoothstep(0.96, 0.99, fract(col)));
    const tint = mx_noise_float(vec3(floor(col), rowI, 3.1).mul(1.7)).mul(0.5).add(0.5);
    const grime = mx_noise_float(p.mul(3)).mul(0.5).add(0.5), fine = mx_noise_float(p.mul(40)).mul(0.5).add(0.5);
    const low = smoothstep(S.y - 0.2, S.y - 0.75, p.y);                 // wet band toward the water
    const streak = smoothstep(0.55, 0.8, mx_noise_float(vec3(p.x.mul(6), p.y.mul(0.6), p.z.mul(6))).mul(0.5).add(0.5));
    let c = mix(vec3(0.15, 0.06, 0.035), vec3(0.24, 0.1, 0.055), tint).mul(fine.mul(0.3).add(0.8));
    c = mix(c, vec3(0.2, 0.19, 0.16), mortar);
    c = mix(c, vec3(0.3, 0.29, 0.24), streak.mul(0.35).mul(low.oneMinus()));      // lime bloom
    c = mix(c, vec3(0.05, 0.07, 0.03), low.mul(grime.mul(0.6).add(0.3)));          // slime
    brick.colorNode = c.mul(grime.mul(0.35).add(0.7));
    brick.envMapIntensity = 0.1;
    brick.roughnessNode = mix(float(0.85), float(0.25), low.max(streak.mul(0.4))).add(mortar.mul(0.1));
    const vault = new Mesh(new CylinderGeometry(S.r, S.r, L, 48, 1, true).rotateZ(Math.PI / 2), brick);
    vault.position.set(cx, S.y, S.z); vault.receiveShadow = true;
    this.root.add(vault);
    for (const ex of [S.x0, S.x1]) {
      const cap = new Mesh(new CircleGeometry(S.r, 40).rotateY(ex < 0 ? Math.PI / 2 : -Math.PI / 2), brick.clone());
      (cap.material as any).side = DoubleSide; cap.position.set(ex, S.y, S.z); this.root.add(cap);
      // the outflow: a dark round culvert mouth with an iron grille
      const mouth = new Mesh(new CircleGeometry(0.4, 24).rotateY(ex < 0 ? Math.PI / 2 : -Math.PI / 2), new MeshBasicNodeMaterial({ color: 0x020202 }));
      mouth.position.set(ex + (ex < 0 ? 0.01 : -0.01), S.y - 0.35, S.z); this.root.add(mouth);
      for (let i = -3; i <= 3; i++) { const bar = new Mesh(new CylinderGeometry(0.012, 0.012, 0.8, 6), this.iron()); bar.position.set(ex + (ex < 0 ? 0.03 : -0.03), S.y - 0.35, S.z + i * 0.1); this.root.add(bar); }
    }
    // ---- ledges: worn stone setts with a kerb, and the water between them
    const stone = new MeshStandardNodeMaterial();
    const q = positionWorld;
    const setts = smoothstep(0.03, 0.0, fract(q.x.div(0.3)).min(fract(q.x.div(0.3)).oneMinus()));
    stone.colorNode = mix(vec3(0.16, 0.15, 0.13), vec3(0.24, 0.22, 0.19), mx_noise_float(q.mul(9)).mul(0.5).add(0.5)).mul(setts.mul(-0.4).add(1)).mul(mx_noise_float(q.mul(2)).mul(0.3).add(0.8));
    stone.roughnessNode = float(0.7).sub(smoothstep(0.6, 0.8, mx_noise_float(q.mul(1.5)).mul(0.5).add(0.5)).mul(0.45));
    for (const sd of [-1, 1]) {
      const ledge = new Mesh(new BoxGeometry(L, 0.5, 0.32), stone);
      ledge.position.set(cx, LEDGE.y - 0.25, S.z + sd * 0.72); ledge.receiveShadow = ledge.castShadow = true; this.root.add(ledge);
    }
    const water = new MeshPhysicalNodeMaterial({ roughness: 0.12 });
    water.envMapIntensity = 0.05;
    const flow = positionWorld.x.add(time.mul(0.35));
    const ripple = mx_noise_float(vec3(flow.mul(3), positionWorld.z.mul(6), time.mul(0.3))).mul(0.5).add(0.5);
    const scum = smoothstep(0.62, 0.8, mx_noise_float(vec3(flow.mul(0.9), positionWorld.z.mul(2.2), 1.3)).mul(0.5).add(0.5));
    water.colorNode = mix(vec3(0.018, 0.022, 0.012), vec3(0.07, 0.06, 0.035), scum.mul(0.75)).add(ripple.mul(0.01));
    water.roughnessNode = mix(float(0.1).add(ripple.mul(0.12)), float(0.6), scum);
    const ch = new Mesh(new PlaneGeometry(L, 1.12, 80, 4).rotateX(-Math.PI / 2), water);
    ch.position.set(cx, S.y - 0.6, S.z); ch.receiveShadow = true; this.root.add(ch);
    // ---- pipes along the crown, on iron brackets
    const rust = this.iron();
    for (const [dz, r] of [[0.45, 0.06], [0.62, 0.035]] as const) {
      const pipe = new Mesh(new CylinderGeometry(r, r, L, 16).rotateZ(Math.PI / 2), rust);
      const zz = S.z + dz, yy = S.y + Math.sqrt(S.r * S.r - dz * dz) - r - 0.06;
      pipe.position.set(cx, yy, zz); pipe.castShadow = true; this.root.add(pipe);
      for (let x = S.x0 + 1; x < S.x1; x += 2.5) { const br = new Mesh(new BoxGeometry(0.03, 0.12, 0.03), rust); br.position.set(x, yy + r + 0.04, zz); this.root.add(br); }
    }
    // ---- street grates: barred openings in the crown with daylight falling through
    for (const gx of GRATES) {
      const top = S.y + S.r - 0.02;
      for (let i = -3; i <= 3; i++) { const bar = new Mesh(new BoxGeometry(0.03, 0.06, 0.5), rust); bar.position.set(gx + i * 0.07, top, S.z); this.root.add(bar); }
      const hole = new Mesh(new PlaneGeometry(0.48, 0.48).rotateX(Math.PI / 2), new MeshBasicNodeMaterial({ color: 0xcfe0f0 }));
      hole.position.set(gx, top + 0.035, S.z); this.root.add(hole);
      const beam = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide });
      const fall = uv().y;                                // 0 at the floor, 1 at the grate
      const motes = smoothstep(0.86, 0.95, mx_noise_float(positionLocal.mul(30).add(vec3(0, time.mul(0.1), 0))).mul(0.5).add(0.5));
      const edge = sin(fract(uv().x.mul(4)).mul(Math.PI)).pow(2);
      beam.colorNode = vec3(0.55, 0.62, 0.7).mul(fall.mul(0.7).add(0.15).mul(0.16).add(motes.mul(0.25))).mul(edge);
      const shaft = new Mesh(new CylinderGeometry(0.26, 0.42, S.r * 2 - 0.4, 4, 1, true), beam);
      shaft.rotation.y = Math.PI / 4; shaft.position.set(gx, S.y + 0.1, S.z); shaft.renderOrder = 5; this.root.add(shaft);
      const l = new PointLight(0xc8d8ff, 0, 3.5, 1.6); l.position.set(gx, S.y + 0.6, S.z); l.userData.on = 2.2; this.root.add(l); this.lights.push(l);
    }
    // ---- The Duke's court: a sardine-tin throne on the ledge, a candle stub, two guards
    this.root.add(this.court);
    const tin = new MeshStandardNodeMaterial({ roughness: 0.3, metalness: 0.9 });
    tin.colorNode = mix(color(0x9aa4a8), color(0x6a7478), smoothstep(0.45, 0.55, fract(positionLocal.x.mul(30))));
    const throne = new Mesh(new BoxGeometry(0.22, 0.07, 0.12), tin); throne.position.set(DUKE_X, LEDGE.y + 0.035, LEDGE.z0 + 0.1); this.court.add(throne);
    const lid = new Mesh(new BoxGeometry(0.22, 0.004, 0.13), tin); lid.position.set(DUKE_X, LEDGE.y + 0.13, LEDGE.z0 + 0.03); lid.rotation.x = -1.25; this.court.add(lid);
    this.duke = new Rat({ crown: true, monocle: true, tint: 0x4a3a2a });
    this.duke.root.scale.setScalar(1.7);
    this.duke.root.position.set(DUKE_X, LEDGE.y + 0.07, LEDGE.z0 + 0.1);
    this.duke.root.rotation.y = Math.PI / 2 + 0.6;
    this.court.add(this.duke.root);
    for (const sd of [-1, 1]) {
      const g = new Rat(); g.root.scale.setScalar(1.35);
      g.root.position.set(DUKE_X + sd * 0.42, LEDGE.y, LEDGE.z0 + 0.12); g.root.rotation.y = Math.PI / 2 - sd * 0.9 + 0.3;
      this.court.add(g.root); this.guards.push(g);
    }
    const wax = new Mesh(new CylinderGeometry(0.012, 0.014, 0.05, 10), new MeshStandardNodeMaterial({ color: 0xe8dcc0, roughness: 0.6 }));
    wax.position.set(DUKE_X - 0.2, LEDGE.y + 0.025, LEDGE.z0 + 0.06); this.court.add(wax);
    const flame = new Mesh(new SphereGeometry(0.008, 8, 6).scale(1, 1.8, 1), new MeshBasicNodeMaterial({ color: 0xffc070 }));
    flame.position.set(DUKE_X - 0.2, LEDGE.y + 0.062, LEDGE.z0 + 0.06); this.court.add(flame);
    // pivot the court about the throne so it can tip over the ledge edge
    this.court.position.copy(this.pivot);
    for (const c of this.court.children) c.position.sub(this.pivot);
    const cl = new PointLight(0xffa850, 0, 2.6, 1.8); cl.position.set(DUKE_X - 0.2, LEDGE.y + 0.15, LEDGE.z0 + 0.15); cl.userData.on = 1.4; cl.userData.flicker = true; this.root.add(cl); this.courtLight = cl; this.lights.push(cl);
    // ---- the Animal Market door: an old cupboard door set into the bricks, a painted sign, a lantern and a mouse on the door
    const wood = new MeshStandardNodeMaterial({ roughness: 0.75 });
    wood.colorNode = mix(color(0x3a2a1a), color(0x5a4028), sin(positionLocal.y.mul(120).add(mx_noise_float(positionLocal.mul(12)).mul(5))).mul(0.5).add(0.5));
    const wallZ = LEDGE.z0 - 0.05;
    const planks = new MeshStandardNodeMaterial({ roughness: 0.75 });
    const pl = fract(positionLocal.x.div(0.085).add(0.5));
    planks.colorNode = mix(color(0x3a2a1a), color(0x5a4028), sin(positionLocal.y.mul(140).add(mx_noise_float(positionLocal.mul(14)).mul(5))).mul(0.5).add(0.5)).mul(smoothstep(0.0, 0.06, pl).mul(smoothstep(1.0, 0.94, pl)).mul(0.6).add(0.4));
    const door = new Mesh(new BoxGeometry(0.42, 0.62, 0.04), planks); door.position.set(DOOR_X, LEDGE.y + 0.33, wallZ); this.root.add(door);
    for (const sy of [0.12, 0.5]) { const strap = new Mesh(new BoxGeometry(0.44, 0.03, 0.01), this.iron()); strap.position.set(DOOR_X, LEDGE.y + sy, wallZ + 0.025); this.root.add(strap); }
    const gap = new Mesh(new BoxGeometry(0.4, 0.012, 0.02), new MeshBasicNodeMaterial({ color: 0xffb860 })); gap.position.set(DOOR_X, LEDGE.y + 0.012, wallZ + 0.02); this.root.add(gap);
    // a hanging sign over the ledge, readable as you walk up from either side
    for (const ry of [Math.PI / 2, -Math.PI / 2]) { const hs = new Mesh(new PlaneGeometry(0.34, 0.09), new MeshStandardNodeMaterial({ roughness: 0.8 })); (hs.material as any).colorNode = texture(signTexture()).rgb; hs.position.set(DOOR_X - 0.55 + (ry > 0 ? 0.003 : -0.003), LEDGE.y + 0.72, LEDGE.z0 + 0.12); hs.rotation.y = ry; this.root.add(hs); }
    const bracket = new Mesh(new BoxGeometry(0.012, 0.012, 0.22), this.iron()); bracket.position.set(DOOR_X - 0.55, LEDGE.y + 0.78, LEDGE.z0 + 0.04); this.root.add(bracket);
    const frame = new Mesh(new TorusGeometry(0.26, 0.035, 8, 24, Math.PI), brick.clone()); (frame.material as any).side = DoubleSide;
    frame.position.set(DOOR_X, LEDGE.y + 0.4, wallZ + 0.01); this.root.add(frame);
    const knob = new Mesh(new SphereGeometry(0.016, 10, 8), new MeshStandardNodeMaterial({ color: 0xb08a40, roughness: 0.3, metalness: 1 })); knob.position.set(DOOR_X + 0.13, LEDGE.y + 0.3, wallZ + 0.03); this.root.add(knob);
    const sign = new Mesh(new PlaneGeometry(0.5, 0.13), new MeshStandardNodeMaterial({ roughness: 0.8 }));
    (sign.material as any).colorNode = texture(signTexture()).rgb;
    sign.position.set(DOOR_X, LEDGE.y + 0.78, LEDGE.z0 - 0.02); sign.rotation.x = -0.15; this.root.add(sign);
    const lantern = new Mesh(new CylinderGeometry(0.03, 0.035, 0.07, 8), new MeshBasicNodeMaterial({ color: 0xffd080 }));
    lantern.position.set(DOOR_X - 0.32, LEDGE.y + 0.62, LEDGE.z0 + 0.04); this.root.add(lantern);
    const ll = new PointLight(0xffb060, 0, 3, 1.8); ll.position.copy(lantern.position).add(new Vector3(0, -0.05, 0.12)); ll.userData.on = 1.6; ll.userData.flicker = true; this.root.add(ll); this.lights.push(ll);
    this.doorman = makeCritter('mouse');
    this.doorman.group.position.set(DOOR_X + 0.32, LEDGE.y, LEDGE.z0 + 0.12); this.doorman.group.rotation.y = Math.PI / 2 + 0.8; this.doorman.group.scale.setScalar(1.1);
    this.root.add(this.doorman.group);
    // ---- odds and ends the water brought: a bottle, a lost shoe, a tangle of weed
    const glass = new MeshPhysicalNodeMaterial({ color: 0x2e5a2a, roughness: 0.1, transmission: 0.6, transparent: true, opacity: 0.8 });
    const bottle = new Mesh(new CylinderGeometry(0.03, 0.03, 0.2, 12).rotateZ(Math.PI / 2), glass); bottle.position.set(-6, LEDGE.y + 0.03, LEDGE.z1 - 0.06); bottle.rotation.y = 0.4; this.root.add(bottle);
    const shoe = new Mesh(new SphereGeometry(0.06, 12, 8).scale(1.8, 0.7, 0.8), new MeshStandardNodeMaterial({ color: 0x3a2418, roughness: 0.6 })); shoe.position.set(6.5, LEDGE.y + 0.03, LEDGE.z0 + 0.08); this.root.add(shoe);
    this.root.add(this.breach);
    for (const l of this.lights) { this.root.remove(l); this.lightRoot.add(l); }
    this.root.traverse((o: any) => { if (o.isMesh && o.material && !this.mats.includes(o.material)) this.mats.push(o.material); });
  }

  private ironMat: any = null;
  private iron() {
    if (this.ironMat) return this.ironMat;
    const m = new MeshStandardNodeMaterial({ metalness: 0.6 });
    const n = mx_noise_float(positionWorld.mul(14)).mul(0.5).add(0.5);
    m.colorNode = mix(vec3(0.05, 0.045, 0.04), vec3(0.2, 0.08, 0.03), smoothstep(0.45, 0.75, n));
    m.roughnessNode = mix(float(0.45), float(0.9), smoothstep(0.45, 0.75, n));
    this.ironMat = m;
    return m;
  }

  /** Where the mole broke in: a ragged hole of dirt and loose bricks on the wall. */
  setBreach(at: Vector3 | null) {
    for (const c of [...this.breach.children]) { this.breach.remove(c); (c as Mesh).geometry?.dispose(); }
    if (!at) return;
    // always on the north wall just above the ledge, where the mole climbs out
    const dy = LEDGE.y + 0.32 - SEWER.y, dir = new Vector3(0, dy, -Math.sqrt(SEWER.r * SEWER.r - dy * dy)).normalize();
    const pos = new Vector3(at.x, SEWER.y, SEWER.z).addScaledVector(dir, SEWER.r - 0.01);
    const dark = new Mesh(new CircleGeometry(0.2, 14), new MeshStandardNodeMaterial({ color: 0x0a0604, roughness: 1 }));
    dark.position.copy(pos); dark.lookAt(new Vector3(at.x, SEWER.y, SEWER.z)); this.breach.add(dark);
    const bm = new MeshStandardNodeMaterial({ color: 0x3a1a10, roughness: 0.9 });
    for (let i = 0; i < 9; i++) {
      const b = new Mesh(new BoxGeometry(0.055, 0.025, 0.03), bm);
      b.position.set(at.x + (Math.random() - 0.5) * 0.5, LEDGE.y + 0.02, LEDGE.z0 + 0.05 + Math.random() * 0.18);
      b.rotation.set(Math.random(), Math.random() * 6, Math.random() * 0.5); this.breach.add(b);
    }
  }

  /** Collapse k = 0..1: the ledge gives way, the court tips into the channel and floats off. */
  sinkCourt(k: number) {
    const e = k * k;
    // tip forward over the ledge edge (toward the water), drop in, then drift off downstream
    const tip = Math.min(1, k * 2.2), fall = MathUtils.clamp((k - 0.3) / 0.4, 0, 1);
    this.court.position.set(this.pivot.x + e * 1.2, this.pivot.y - fall * 0.5 + Math.sin(k * 18) * 0.012 * (1 - k), this.pivot.z + fall * 0.35);
    this.court.rotation.set(tip * 0.9, 0, Math.sin(k * 9) * 0.12);
    if (k >= 1) this.courtGone();
  }
  /** After the collapse: no court, a ragged hole in the ledge where it stood. */
  courtGone(hole = true) {
    this.court.visible = false;
    if (this.courtLight) this.courtLight.userData.on = 0;
    if (hole && !this.hole) {
      const m = new MeshStandardNodeMaterial({ color: 0x050403, roughness: 1 });
      this.hole = new Mesh(new CircleGeometry(0.2, 18), m);
      this.hole.rotation.x = -Math.PI / 2; this.hole.scale.set(1.6, 1, 0.8);
      this.hole.position.set(DUKE_X, LEDGE.y + 0.004, LEDGE.z0 + 0.12);
      this.root.add(this.hole);
    }
  }

  setActive(on: boolean) {
    this.root.visible = on;
    for (const l of this.lights) l.intensity = on ? l.userData.on : 0;
  }

  update(dt: number, t: number, talking: boolean) {
    this.duke.talk = talking ? 1 : 0;
    this.duke.update(dt);
    for (const g of this.guards) g.update(dt);
    this.doorman.anim(t, 0.3);
    for (const l of this.lights) if (l.userData.flicker && l.intensity > 0) l.intensity = l.userData.on * (0.85 + Math.sin(t * 17) * 0.06 + Math.sin(t * 31) * 0.05);
  }

  dispose() {
    this.duke.dispose();
    (this.hole?.material as any)?.dispose(); this.hole?.geometry.dispose();
    for (const g of this.guards) g.dispose();
    this.root.traverse((o: any) => { if (o.isMesh) o.geometry.dispose(); });
    for (const m of this.mats) m.dispose?.();
    this.root.clear();
  }
}

function signTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 132;
  const k = c.getContext('2d')!;
  k.fillStyle = '#3a2a1c'; k.fillRect(0, 0, 512, 132);
  for (let i = 0; i < 900; i++) { k.fillStyle = `rgba(0,0,0,${Math.random() * 0.25})`; k.fillRect(Math.random() * 512, Math.random() * 132, 3, 1); }
  k.fillStyle = '#e8c878'; k.font = 'bold 54px Georgia, serif'; k.textAlign = 'center'; k.textBaseline = 'middle';
  k.fillText('ANIMAL MARKET', 256, 60);
  k.font = 'italic 24px Georgia, serif'; k.fillStyle = '#c8b088'; k.fillText('knock twice · no humans', 256, 108);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
  return t;
}
