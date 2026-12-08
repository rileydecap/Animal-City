// @ts-nocheck -- TSL node typings are stricter than the runtime here
// The farmers' market from below (Phase 3, M2): the mole pops up under a
// stall, where dropped produce and a trader's cash tin wait. Each stall has a
// trader (seen mostly as boots and trousers) who faces the customers, turns
// to restock from the crates behind, and fills a Noticed meter when they see
// the mole moving. A full meter means the broom.
import { CircleGeometry, MeshBasicNodeMaterial, Group, Mesh, Vector3, SphereGeometry, ConeGeometry, CylinderGeometry, BoxGeometry, ExtrudeGeometry, Shape, MeshStandardNodeMaterial, MeshPhysicalNodeMaterial, MathUtils } from 'three/webgpu';
import { positionLocal, mx_noise_float, mix, color, smoothstep, float, uniform, vec3, uv } from 'three/tsl';
import { Human, type HumanLook } from '../animals/human';

export const G = 2.4;
const TOP = G + 0.1;                       // the square's paving
/** Stall centres (x, z). Tables are 1.0 m deep (x) and 3.2 m long (z); traders stand on the -x side. */
export const STALLS: Array<[number, number]> = [[-12, -92], [-12, -101], [-12, -110]];
/** Where the mole may roam once up: under the table and the trader's side. */
export const ZONE = { x0: -1.9, x1: 0.45, dz: 1.55 }; // relative to the stall centre
const LOOKS: HumanLook[] = [
  { trousers: 0x5a4632, jumper: 0x6b2f2a, apron: 0x3f5a3a, hair: 0x3a2a1e, skin: 0xc99a7a },
  { trousers: 0x2f3a4a, jumper: 0xb8a88a, apron: 0x2e3e52, hair: 0x8a8a86, skin: 0xe0b89a },
  { trousers: 0x4a4a3a, jumper: 0x2f4a3a, apron: 0x7a5a3a, hair: 0x1a1410, skin: 0x8a5a3e },
];
const SHOUTS = ['Oi! Get out of my carrots!', 'A MOLE! Under the cheese!', 'Shoo! Go on, shoo!', 'Not again, you little digger!'];

export interface Loot { id: string; pos: Vector3; mesh: Mesh; stall: number; coins?: number }
interface Trader { hm?: boolean; hidT?: number; cone?: Mesh; h: Human; stall: number; z: number; goal: number; face: number; wait: number; noticed: number; state: 'work' | 'chase' | 'back'; shout: number }

/** Which stall's under-table area a point is in, or -1. */
export function stallUnder(p: Vector3, margin = 0): number {
  return STALLS.findIndex(([x, z]) => Math.abs(p.x - (x + 0.02)) < 0.45 + margin && Math.abs(p.z - z) < 1.45 + margin);
}

export class Market {
  readonly root = new Group();
  readonly loot: Loot[] = [];
  private traders: Trader[] = [];
  private respawn = [0, 0, 0];
  private mats: Record<string, any> = {};
  private geos: Record<string, any> = {};

  constructor(private ready: (stall: number) => boolean = () => true, private emptied: (stall: number) => void = () => {}) {
    STALLS.forEach(([x, z], i) => {
      const h = new Human(LOOKS[i]);
      h.root.position.set(x - 1.0, TOP - 0.1 + 0.1, z);
      this.root.add(h.root);
      // what they can see: a faint red fan on the ground, brighter as they notice
      const coneMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
      const uN = uniform(0);
      coneMat.colorNode = vec3(1, 0.25, 0.15);
      coneMat.opacityNode = uN.mul(0.35).add(0.07).mul(smoothstep(1.0, 0.25, uv().sub(0.5).length().mul(2)));
      const cone = new Mesh(new CircleGeometry(3.2, 28, -Math.PI / 2 - 1.05, 2.1).rotateX(-Math.PI / 2), coneMat);
      cone.position.y = 0.012; cone.renderOrder = 2; (cone as any).uN = uN;
      h.root.add(cone);
      this.traders.push({ h, stall: i, z, goal: z, face: Math.PI / 2, wait: 2 + i, noticed: 0, state: 'work', shout: 0, cone });
    });
    this.buildLootKit();
    for (let i = 0; i < STALLS.length; i++) if (this.ready(i)) this.stock(i); else this.respawn[i] = 1;
  }

  // ------------------------------------------------------------------ loot
  private buildLootKit() {
    const m = (c: number, r: number, extra: any = {}) => new MeshStandardNodeMaterial({ color: c, roughness: r, ...extra });
    const carrot = new MeshStandardNodeMaterial({ roughness: 0.6 });
    carrot.colorNode = color(0xd8661c).mul(smoothstep(0.35, 0.5, positionLocal.y.mul(90).sin().abs()).mul(0.12).add(0.88));
    const apple = new MeshPhysicalNodeMaterial({ roughness: 0.35, clearcoat: 0.4 });
    apple.colorNode = mix(color(0x8a1a14), color(0xc8a040), smoothstep(-0.02, 0.04, positionLocal.y).mul(mx_noise_float(positionLocal.mul(60)).mul(0.5).add(0.5)).mul(0.6));
    const cheese = new MeshStandardNodeMaterial({ roughness: 0.55 });
    cheese.colorNode = color(0xe8c050).mul(smoothstep(0.55, 0.62, mx_noise_float(positionLocal.mul(70)).mul(0.5).add(0.5)).oneMinus().mul(0.3).add(0.7));
    this.mats = { carrot, apple, cheese, leaf: m(0x3f6a2a, 0.7), coin: m(0xc8a050, 0.3, { metalness: 1 }), wallet: m(0x4a2a18, 0.6), tin: m(0x3a5a6a, 0.4, { metalness: 0.7 }) };
    const wedge = new Shape(); wedge.moveTo(0, 0); wedge.lineTo(0.09, 0); wedge.lineTo(0, 0.06); wedge.closePath();
    this.geos = {
      carrot: new ConeGeometry(0.014, 0.12, 10).rotateX(Math.PI / 2),
      leaf: new ConeGeometry(0.012, 0.05, 6).rotateX(-Math.PI / 2).translate(0, 0, -0.08),
      apple: new SphereGeometry(0.035, 14, 10).scale(1, 0.88, 1),
      cheese: new ExtrudeGeometry(wedge, { depth: 0.05, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(-0.03, 0, 0.02),
      coin: new CylinderGeometry(0.011, 0.011, 0.002, 16),
      wallet: new BoxGeometry(0.1, 0.018, 0.075),
      tin: new BoxGeometry(0.16, 0.07, 0.1),
    };
  }

  private add(stall: number, id: string, x: number, z: number, coins?: number) {
    const [sx, sz] = STALLS[stall];
    const pos = new Vector3(sx + x, TOP, sz + z);
    const kind = id === 'coins' ? 'tin' : id;
    const mesh = new Mesh(this.geos[kind], this.mats[kind]);
    if (id === 'carrot') { const l = new Mesh(this.geos.leaf, this.mats.leaf); mesh.add(l); }
    const lift = { carrot: 0.014, apple: 0.03, cheese: 0, coins: 0.035, wallet: 0.009 }[id] ?? 0.01;
    mesh.position.copy(pos).add(new Vector3(0, lift, 0));
    mesh.rotation.y = Math.random() * 6.3;
    mesh.castShadow = mesh.receiveShadow = true;
    this.root.add(mesh);
    this.loot.push({ id, pos, mesh, stall, coins });
  }

  /** Dropped produce under the table (safe), better pickings on the trader's side (risky). */
  private stock(i: number) {
    const r = () => Math.random() - 0.5;
    this.add(i, Math.random() < 0.5 ? 'carrot' : 'apple', 0.05 + r() * 0.5, r() * 2.4);
    this.add(i, 'apple', 0.05 + r() * 0.5, r() * 2.4);
    this.add(i, 'cheese', -1.45 + r() * 0.3, r() * 2.2);
    this.add(i, 'coins', -0.75, (i % 2 ? 1 : -1) * 1.1, 6 + Math.floor(Math.random() * 10));
    if (Math.random() < 0.3) this.add(i, 'wallet', -1.2 + r() * 0.4, r() * 2.4);
  }

  /** Restock emptied stalls (runs above and below ground). */
  tick(dt: number) { for (let i = 0; i < 3; i++) if (this.respawn[i] > 0 && this.ready(i)) { this.respawn[i] = 0; this.stock(i); } }

  take(l: Loot) {
    this.root.remove(l.mesh);
    this.loot.splice(this.loot.indexOf(l), 1);
    // any grab starts the stall's restock clock (saved), so Quit/Continue can't refill a half-looted stall
    this.emptied(l.stall);
    if (!this.loot.some((x) => x.stall === l.stall)) this.respawn[l.stall] = 1;
  }

  // ------------------------------------------------------------------ traders
  /** Advance the traders. mole: where the mole is on the surface (null when underground). Returns the highest Noticed
   *  level (0..1), whether a broom just hit the mole, and a shout line with where it came from. */
  update(dt: number, mole: Vector3 | null, moving: boolean): { noticed: number; hit: boolean; shout: { text: string; at: Vector3 } | null; hm: Vector3 | null } {
    let best = 0, hit = false, shout: { text: string; at: Vector3 } | null = null, hm: Vector3 | null = null;
    for (const t of this.traders) {
      const h = t.h, p = h.root.position, [sx, sz] = STALLS[t.stall];
      let speed = 0, faceWant = t.face;
      if (t.state === 'work') {
        // pace behind the table, serve (face +x), now and then turn round to the crates (face -x)
        t.wait -= dt;
        if (t.wait <= 0) {
          t.goal = sz + (Math.random() - 0.5) * 2.4;
          t.face = Math.random() < 0.3 ? -Math.PI / 2 : Math.PI / 2;
          t.wait = 3 + Math.random() * 4;
        }
        const dz = t.goal - p.z;
        if (Math.abs(dz) > 0.05) { speed = 0.6; faceWant = dz > 0 ? 0 : Math.PI; p.z += Math.sign(dz) * Math.min(Math.abs(dz), 0.6 * dt); }
        else faceWant = t.face;
        p.x = MathUtils.damp(p.x, sx - 1.0, 3, dt);
        // seeing the mole: in front of them, not under the cloth, closer and moving is worse
        if (mole && Math.abs(mole.z - sz) < 3 && stallUnder(mole, 0.05) !== t.stall) {
          const dx = mole.x - p.x, dzz = mole.z - p.z, d = Math.hypot(dx, dzz);
          const ang = Math.atan2(dx, dzz), rel = Math.abs(((ang - h.root.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
          if (rel < 1.05 && d < 3.2) t.noticed += dt * (moving ? 0.9 : 0.3) * (1.4 - d / 3.2);
          else t.noticed -= dt * 0.25;
        } else t.noticed -= dt * 0.35;
        t.noticed = MathUtils.clamp(t.noticed, 0, 1);
        if (t.noticed > 0.5 && !t.hm) { t.hm = true; hm = p.clone().add(new Vector3(0, 1.0, 0)); }
        if (t.noticed < 0.2) t.hm = false;
        if (t.noticed >= 1 && mole) { t.state = 'chase'; t.shout = 0; shout = { text: SHOUTS[Math.floor(Math.random() * SHOUTS.length)], at: p.clone().add(new Vector3(0, 1.0, 0)) }; }
      } else if (t.state === 'chase') {
        t.shout += dt;
        if (!mole || t.shout > 6) { t.state = 'back'; }
        else {
          const under = stallUnder(mole, 0.02) === t.stall;
          // under the cloth: they can't get round the table, only jab at the back edge; give up after a while
          t.hidT = under ? (t.hidT ?? 0) + dt : 0;
          if (t.hidT > 1.5) t.state = 'back';
          const gx = under ? Math.min(mole.x, sx - 0.6) : mole.x;
          const dx = gx - p.x, dzz = mole.z - p.z, d = Math.hypot(dx, dzz);
          faceWant = Math.atan2(mole.x - p.x, dzz);
          if (d > 0.5) { speed = 0.95; p.x += (dx / d) * 0.95 * dt; p.z += (dzz / d) * 0.95 * dt; }
          if (under) p.x = Math.min(p.x, sx - 0.6);
          // the broom reaches about 0.6 m ahead, and only a little way under the table
          const reach = Math.hypot(mole.x - p.x, mole.z - p.z);
          if (reach < 0.75 && t.shout > 0.6 && (!under || mole.x < sx - 0.3)) { hit = true; t.state = 'back'; }
        }
        h.swing = MathUtils.damp(h.swing, 1, 6, dt);
      } else {
        const dx = sx - 1.0 - p.x, dzz = MathUtils.clamp(p.z, sz - 1.2, sz + 1.2) - p.z, d = Math.hypot(dx, dzz);
        if (d > 0.05) { speed = 0.7; faceWant = Math.atan2(dx, dzz); p.x += (dx / d) * Math.min(d, 0.7 * dt); p.z += (dzz / d) * Math.min(d, 0.7 * dt); }
        else { t.state = 'work'; t.noticed = 0; t.wait = 1; }
        t.noticed = Math.max(0, t.noticed - dt);
      }
      if (t.state !== 'chase') h.swing = MathUtils.damp(h.swing, 0, 4, dt);
      // turn smoothly
      const dy = ((faceWant - h.root.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      h.root.rotation.y += dy * Math.min(1, dt * 5);
      h.walk = MathUtils.damp(h.walk, speed > 0 ? Math.min(1, speed) : 0, 6, dt);
      h.update(dt);
      (t.cone as any).uN.value = t.state === 'chase' ? 1 : t.noticed;
      best = Math.max(best, t.state === 'chase' ? 1 : t.noticed);
    }
    return { noticed: best, hit, shout, hm };
  }

  /** Ground distance from p to the nearest trader. */
  nearTrader(p: Vector3) { let d = 1e9; for (const t of this.traders) d = Math.min(d, Math.hypot(p.x - t.h.root.position.x, p.z - t.h.root.position.z)); return d; }

  /** Keep the mole out of the traders' boots. */
  pushOut(p: Vector3) {
    for (const t of this.traders) {
      const q = t.h.root.position, dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz);
      if (d < 0.32 && d > 1e-4) { p.x = q.x + (dx / d) * 0.32; p.z = q.z + (dz / d) * 0.32; }
    }
  }

  /** The mole went back down: traders calm down after a moment. */
  calm() { for (const t of this.traders) if (t.state === 'chase') t.state = 'back'; }

  dispose() {
    for (const t of this.traders) { t.h.dispose(); t.cone?.geometry.dispose(); (t.cone?.material as any)?.dispose(); }
    for (const g of Object.values(this.geos)) g.dispose();
    for (const m of Object.values(this.mats)) m.dispose();
    this.root.clear();
  }
}
