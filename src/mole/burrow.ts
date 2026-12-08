// @ts-nocheck -- TSL node typings are stricter than the runtime here
// The mole's burrow network (Phase 3, M3): rooms dug off the nest chamber as
// the Burrow track grows. A pantry of stored worms (real moles keep live worms
// in larders), glowing mushrooms, a matchbox workshop with a speaking tube up
// to Biscuit, a map room with bunks for the crew, and a tin-can rail cart that
// runs to the old sewer. Crew moles live here and the haul piles up by the nest.
import { Group, Mesh, Vector3, InstancedMesh, Matrix4, Quaternion, Euler, Color, PointLight, CylinderGeometry, BoxGeometry, SphereGeometry, TubeGeometry, CatmullRomCurve3, TorusGeometry, ConeGeometry, PlaneGeometry, MeshStandardNodeMaterial, DoubleSide } from 'three/webgpu';
import { positionLocal, positionWorld, mx_noise_float, mix, color, vec3, float, smoothstep, abs, sin, time, uv, fract, floor, min } from 'three/tsl';
import type { Soil } from './soil';
import { Mole } from '../animals/mole';
import { SEWER } from './sewer';
import type { Digger } from './moleCrew';

const R = 0.21;

export class Burrow {
  readonly root = new Group();
  /** Lights stay in the scene (intensity 0 until built) so buying a room never recompiles shaders. */
  readonly lightRoot = new Group();
  readonly pantry: Vector3; readonly workshop: Vector3; readonly hq: Vector3; readonly railA: Vector3; readonly railB: Vector3;
  private tier = 0;
  private built = new Set<number>();
  private glowLights: PointLight[] = [];
  private pantryWorms: InstancedMesh | null = null;
  private haulPile: InstancedMesh | null = null;
  private crew: Array<{ m: Mole; d: Digger; t: number }> = [];
  readonly cart = new Group();
  private mats: any[] = [];
  private t = 0;
  /** Which end the cart waits at: 0 nest, 1 sewer. */
  cartAt = 0;

  constructor(private soil: Soil, private home: Vector3) {
    const H = home;
    this.pantry = H.clone().add(new Vector3(-1.55, -0.25, 0.1));
    this.workshop = H.clone().add(new Vector3(1.65, -0.2, -0.35));
    this.hq = H.clone().add(new Vector3(0, 0.2, -2.25));
    this.railA = H.clone().add(new Vector3(0.8, -0.5, 0.95));
    this.railB = new Vector3(this.railA.x, SEWER.y + 0.05, SEWER.z - 1.45);
    for (const [c, k] of [[0xa8ffc0, 0], [0xa8ffc0, 0], [0xffc890, 0]] as const) {
      const l = new PointLight(c, k, 3.2, 2); this.lightRoot.add(l); this.glowLights.push(l);
    }
    this.glowLights[0].position.copy(H).add(new Vector3(0, 0.35, 0));
    this.glowLights[1].position.copy(this.hq).add(new Vector3(0, 0.45, 0));
    this.glowLights[2].position.copy(this.workshop).add(new Vector3(0, 0.3, 0));
    // haul pile: caps, buttons and coins heaped by the nest
    {
      const gold = this.mat(new MeshStandardNodeMaterial({ roughness: 0.3, metalness: 1 }));
      this.haulPile = new InstancedMesh(new CylinderGeometry(0.022, 0.022, 0.005, 14), gold, 40);
      this.haulPile.count = 0;
      const cols = [new Color(0xd4a640), new Color(0xc9ccd2), new Color(0xb87333), new Color(0xe0c060)];
      for (let i = 0; i < 40; i++) this.haulPile.setColorAt(i, cols[i % 4]);
      this.root.add(this.haulPile);
    }
  }

  private mat<T>(m: T): T { this.mats.push(m); return m; }

  /** Floor height under (x, z), searching down from y through open tunnel. */
  private floorAt(x: number, y: number, z: number) {
    const q = new Vector3(x, y, z);
    for (let k = 0; k < 80 && this.soil.open(q); k++) q.y -= 0.02;
    return q.y + 0.01;
  }
  private onFloor(o: { position: Vector3 }, x: number, z: number, y: number, lift = 0) { o.position.set(x, this.floorAt(x, y, z) + lift, z); }

  /**
   * Dig rooms up to `tier` (only the ones never dug: `dug` holds tiers already carved
   * into the saved tunnels) and place each room's furniture.
   */
  build(tier: number, dug: (n: number) => boolean, markDug: (n: number) => void) {
    const H = this.home;
    for (let n = 1; n <= tier; n++) {
      if (!dug(n)) {
        if (n === 1) {
          this.soil.carveCapsule(H.clone().add(new Vector3(-0.5, -0.45, 0.05)), this.pantry.clone().add(new Vector3(0.3, -0.2, 0)), R, 0.1);
          this.soil.carve(this.pantry, 0.5, 0.12);
          this.soil.carve(this.pantry.clone().add(new Vector3(-0.25, -0.05, 0.25)), 0.38, 0.12);
        }
        if (n === 3) {
          this.soil.carveCapsule(H.clone().add(new Vector3(0.5, -0.45, -0.1)), this.workshop.clone().add(new Vector3(-0.3, -0.25, 0)), R, 0.1);
          this.soil.carve(this.workshop, 0.55, 0.12);
        }
        if (n === 4) {
          this.soil.carveCapsule(H.clone().add(new Vector3(0, -0.45, -0.5)), this.hq.clone().add(new Vector3(0, -0.7, 0.75)), R * 1.1, 0.1);
          this.soil.carve(this.hq, 1.0, 0.12);
          this.soil.carve(this.hq.clone().add(new Vector3(0.7, -0.15, -0.1)), 0.75, 0.12);
          this.soil.carve(this.hq.clone().add(new Vector3(-0.7, -0.15, -0.1)), 0.75, 0.12);
        }
        if (n === 5) {
          // a straight, gently sloping run to the old sewer, tall enough for the cart
          const a = this.railA, b = this.railB, steps = Math.ceil(a.distanceTo(b) / 0.6);
          this.soil.carveCapsule(H.clone().add(new Vector3(0.3, -0.45, 0.35)), a, R, 0.1);
          for (let i = 0; i < steps; i++) {
            const p0 = a.clone().lerp(b, i / steps), p1 = a.clone().lerp(b, (i + 1) / steps);
            this.soil.carveCapsule(p0, p1, R * 1.15, 0.08);
            this.soil.carveCapsule(p0.clone().add(new Vector3(0, R * 0.6, 0)), p1.clone().add(new Vector3(0, R * 0.6, 0)), R, 0.08);
          }
        }
        markDug(n);
      }
    }
    this.soil.flush(true);
    for (let n = 1; n <= tier; n++) if (!this.built.has(n)) { this.built.add(n); this.furnish(n); }
    this.tier = Math.max(this.tier, tier);
    if (tier >= 2) { this.glowLights[0].intensity = 0.9; if (tier >= 4) this.glowLights[1].intensity = 1.1; }
    if (tier >= 3) this.glowLights[2].intensity = 0.7;
  }

  private furnish(n: number) {
    const H = this.home;
    if (n === 1) {
      // the larder: a heap of stored earthworms in a niche
      const worm = this.mat(new MeshStandardNodeMaterial({ roughness: 0.35 }));
      const t = uv().x;
      worm.colorNode = mix(vec3(0.42, 0.13, 0.14), vec3(0.6, 0.27, 0.25), smoothstep(0.26, 0.3, t).mul(smoothstep(0.42, 0.38, t))).mul(float(1).sub(smoothstep(0.35, 0.5, fract(t.mul(60)).sub(0.5).abs()).mul(0.25)));
      const pts = [0, 1, 2, 3, 4].map((i) => new Vector3(Math.sin(i * 1.3) * 0.02, 0, i * 0.022 - 0.044));
      this.pantryWorms = new InstancedMesh(new TubeGeometry(new CatmullRomCurve3(pts), 20, 0.0065, 6, false), worm, 24);
      this.pantryWorms.count = 0;
      this.root.add(this.pantryWorms);
      // a little wall of packed earth with a scratched worm tally
      const shelf = new Mesh(new SphereGeometry(0.12, 12, 8), this.mat(new MeshStandardNodeMaterial({ color: 0x3a2818, roughness: 1 })));
      shelf.scale.set(1.6, 0.35, 1); this.onFloor(shelf, this.pantry.x - 0.3, this.pantry.z + 0.25, this.pantry.y, 0.01);
      this.root.add(shelf);
    }
    if (n === 2) {
      // glow mushrooms (like Mycena and Panellus): clusters by the walls of every room
      const stem = this.mat(new MeshStandardNodeMaterial({ color: 0x6e7a62, roughness: 0.6 }));
      stem.emissiveNode = vec3(0.05, 0.16, 0.08);
      const cap = this.mat(new MeshStandardNodeMaterial({ color: 0x0c1a10, roughness: 0.4 }));
      cap.emissiveNode = mix(vec3(0.12, 0.75, 0.3), vec3(0.3, 0.85, 0.45), mx_noise_float(positionWorld.mul(40)).mul(0.5).add(0.5)).mul(sin(time.mul(0.7).add(positionWorld.x.mul(9))).mul(0.15).add(0.75));
      const spots: Vector3[] = [];
      const ring = (c: Vector3, r: number, k: number) => { for (let i = 0; i < k; i++) { const a = (i / k) * Math.PI * 2 + Math.random() * 0.4; spots.push(new Vector3(c.x + Math.cos(a) * r, c.y, c.z + Math.sin(a) * r)); } };
      ring(H, 0.58, 7); ring(this.pantry, 0.36, 4); ring(this.workshop, 0.42, 3); ring(this.hq, 0.85, 8);
      const per = 4, N = spots.length * per;
      const sg = new CylinderGeometry(0.0025, 0.0035, 1, 5).translate(0, 0.5, 0);
      const cg = new SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2.2);
      const stems = new InstancedMesh(sg, stem, N), caps = new InstancedMesh(cg, cap, N);
      const m = new Matrix4(), q = new Quaternion(), e = new Euler(), s = new Vector3(), p = new Vector3();
      let i = 0;
      for (const sp of spots) {
        for (let k = 0; k < per; k++, i++) {
          const x = sp.x + (Math.random() - 0.5) * 0.08, z = sp.z + (Math.random() - 0.5) * 0.08;
          const y = this.floorAt(x, sp.y + 0.3, z);
          const h = 0.018 + Math.random() * 0.026, tilt = (Math.random() - 0.5) * 0.5;
          e.set(tilt, Math.random() * 6.3, tilt * 0.7); q.setFromEuler(e);
          stems.setMatrixAt(i, m.compose(p.set(x, y, z), q, s.set(1, h, 1)));
          const top = new Vector3(0, h, 0).applyQuaternion(q).add(p);
          const cr = 0.011 + Math.random() * 0.012;
          caps.setMatrixAt(i, m.compose(top, q, s.set(cr, cr * 0.8, cr)));
        }
      }
      this.root.add(stems, caps);
    }
    if (n === 3) {
      // a matchbox workbench, thimble stools, a spool, a nail pick, and a copper speaking tube up to Biscuit
      const W = this.workshop;
      const card = this.mat(new MeshStandardNodeMaterial({ roughness: 0.85 }));
      const u = uv();
      card.colorNode = mix(vec3(0.62, 0.12, 0.08), vec3(0.9, 0.85, 0.7), smoothstep(0.32, 0.3, abs(u.y.sub(0.5))).mul(smoothstep(0.42, 0.4, abs(u.x.sub(0.5)))));
      const wood = this.mat(new MeshStandardNodeMaterial({ color: 0xc9a77a, roughness: 0.8 }));
      const bench = new Group();
      const sleeve = new Mesh(new BoxGeometry(0.26, 0.09, 0.16), card);
      const tray = new Mesh(new BoxGeometry(0.25, 0.05, 0.155), wood); tray.position.set(0.11, 0.07, 0);
      const strike = new Mesh(new BoxGeometry(0.262, 0.07, 0.005), this.mat(new MeshStandardNodeMaterial({ color: 0x3a2a24, roughness: 1 }))); strike.position.z = 0.081;
      bench.add(sleeve, tray, strike);
      for (let i = 0; i < 5; i++) {
        const mt = new Mesh(new BoxGeometry(0.004, 0.004, 0.09), wood); mt.position.set(0.06 + i * 0.012, 0.1, 0); bench.add(mt);
        const hd = new Mesh(new SphereGeometry(0.0055, 6, 4), this.mat(new MeshStandardNodeMaterial({ color: 0x8a1a10, roughness: 0.7 }))); hd.position.set(0.06 + i * 0.012, 0.1, 0.047); bench.add(hd);
      }
      this.onFloor(bench, W.x + 0.15, W.z - 0.15, W.y, 0.045);
      bench.rotation.y = 0.4;
      const steel = this.mat(new MeshStandardNodeMaterial({ color: 0xb7b9bd, roughness: 0.35, metalness: 1 }));
      for (const [dx, dz] of [[-0.12, 0.08], [0.02, 0.16]]) {
        const th = new Mesh(new CylinderGeometry(0.03, 0.035, 0.06, 16, 1, true), steel); this.onFloor(th, W.x + dx, W.z + dz, W.y, 0.03); this.root.add(th);
        const top = new Mesh(new SphereGeometry(0.03, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2), steel); top.position.copy(th.position).add(new Vector3(0, 0.03, 0)); top.scale.y = 0.4; this.root.add(top);
      }
      const spool = new Group();
      const thread = new Mesh(new CylinderGeometry(0.03, 0.03, 0.05, 18), this.mat(new MeshStandardNodeMaterial({ color: 0x2c4c7a, roughness: 0.9 })));
      spool.add(thread);
      for (const y of [-0.028, 0.028]) { const rim = new Mesh(new CylinderGeometry(0.038, 0.038, 0.006, 18), wood); rim.position.y = y; spool.add(rim); }
      this.onFloor(spool, W.x - 0.2, W.z - 0.2, W.y, 0.031);
      const nail = new Mesh(new CylinderGeometry(0.003, 0.003, 0.2, 6), steel); this.onFloor(nail, W.x + 0.32, W.z + 0.05, W.y, 0.09); nail.rotation.z = 0.35;
      const copper = this.mat(new MeshStandardNodeMaterial({ color: 0xb06a40, roughness: 0.35, metalness: 1 }));
      const tube = new Mesh(new CylinderGeometry(0.018, 0.018, 0.9, 12), copper); this.onFloor(tube, W.x + 0.35, W.z - 0.25, W.y, 0.45);
      const funnel = new Mesh(new ConeGeometry(0.05, 0.08, 16, 1, true), copper); funnel.position.copy(tube.position).add(new Vector3(0, -0.32, 0.03)); funnel.rotation.x = Math.PI / 2 + 0.6;
      this.root.add(bench, spool, nail, tube, funnel);
    }
    if (n === 4) {
      // the map room: a playing-card map of the tunnels on a cork table, and leaf bunks round the walls
      const Q = this.hq;
      const cork = new Mesh(new CylinderGeometry(0.1, 0.11, 0.16, 20), this.mat(new MeshStandardNodeMaterial({ roughness: 0.95 })));
      cork.material.colorNode = mix(color(0x9a7046), color(0xc8a070), mx_noise_float(positionLocal.mul(300)).mul(0.5).add(0.5));
      this.onFloor(cork, Q.x, Q.z, Q.y, 0.08);
      const map = this.mat(new MeshStandardNodeMaterial({ roughness: 0.8 }));
      const u = uv(), x = u.x.mul(6), y = u.y.mul(9);
      const line = (v) => smoothstep(0.06, 0.02, abs(v));
      const ink = line(sin(x.mul(1.7).add(y.mul(0.6))).mul(0.5).sub(fract(y.mul(0.25)).sub(0.5))).max(line(u.x.sub(0.3).sub(sin(y.mul(0.8)).mul(0.08)))).max(line(u.y.sub(0.62).add(sin(x.mul(1.1)).mul(0.05))));
      const cross = smoothstep(0.02, 0.0, abs(u.x.sub(0.72).sub(u.y.sub(0.25)))).max(smoothstep(0.02, 0.0, abs(u.x.sub(0.72).add(u.y.sub(0.25))))).mul(smoothstep(0.06, 0.04, abs(u.x.sub(0.72)).max(abs(u.y.sub(0.25)))));
      map.colorNode = mix(mix(vec3(0.86, 0.82, 0.7), vec3(0.2, 0.16, 0.12), ink.mul(0.85)), vec3(0.7, 0.08, 0.05), cross);
      const top = new Mesh(new BoxGeometry(0.26, 0.004, 0.36), map); top.position.copy(cork.position).add(new Vector3(0, 0.082, 0)); top.rotation.y = 0.3;
      this.root.add(cork, top);
      const leaf = this.mat(new MeshStandardNodeMaterial({ roughness: 0.9, side: DoubleSide }));
      const N = 3 * 70, leaves = new InstancedMesh(new SphereGeometry(1, 8, 4), leaf, N);
      const m = new Matrix4(), q = new Quaternion(), e = new Euler(), s = new Vector3(), p = new Vector3();
      const cols = [new Color(0x2e2114), new Color(0x3b2e1b), new Color(0x241a10), new Color(0x46391f)];
      let i = 0;
      for (const a of [-0.9, Math.PI / 2 + 0.2, Math.PI + 0.9]) {
        const bx = Q.x + Math.cos(a) * 0.72, bz = Q.z + Math.sin(a) * 0.62;
        for (let k = 0; k < 70; k++, i++) {
          const aa = Math.random() * 6.3, r = Math.sqrt(Math.random()) * 0.2;
          const x = bx + Math.cos(aa) * r, z = bz + Math.sin(aa) * r;
          p.set(x, this.floorAt(x, Q.y + 0.4, z) + Math.random() * 0.03, z);
          e.set((Math.random() - 0.5) * 0.8, Math.random() * 6.3, (Math.random() - 0.5) * 0.8);
          leaves.setMatrixAt(i, m.compose(p, q.setFromEuler(e), s.set(0.012 + Math.random() * 0.012, 0.0025, 0.007 + Math.random() * 0.006)));
          leaves.setColorAt(i, cols[i % 4]);
        }
      }
      this.root.add(leaves);
    }
    if (n === 5) {
      // toothpick sleepers, two thin steel rails, and a sardine-tin cart on button wheels
      const a = this.railA, b = this.railB, dir = b.clone().sub(a), len = dir.length(); dir.normalize();
      const yaw = Math.atan2(dir.x, dir.z), pitch = Math.asin(dir.y);
      const steel = this.mat(new MeshStandardNodeMaterial({ color: 0x4a4744, roughness: 0.55, metalness: 0.8 }));
      const wood = this.mat(new MeshStandardNodeMaterial({ color: 0x8a6a44, roughness: 0.85 }));
      const floorY = -R * 1.15 + 0.012;
      for (const sd of [-0.045, 0.045]) {
        const rail = new Mesh(new BoxGeometry(0.008, 0.01, len), steel);
        rail.position.copy(a).addScaledVector(dir, len / 2).add(new Vector3(Math.cos(yaw) * sd, floorY + 0.012, -Math.sin(yaw) * sd));
        rail.rotation.set(-pitch, yaw, 0, 'YXZ');
        this.root.add(rail);
      }
      const K = Math.floor(len / 0.12), sl = new InstancedMesh(new BoxGeometry(0.14, 0.008, 0.016), wood, K);
      const m = new Matrix4(), q = new Quaternion().setFromEuler(new Euler(-pitch, yaw, 0, 'YXZ')), s = new Vector3(1, 1, 1);
      for (let i = 0; i < K; i++) sl.setMatrixAt(i, m.compose(a.clone().addScaledVector(dir, i * 0.12 + 0.06).add(new Vector3(0, floorY + 0.004, 0)), q, s));
      this.root.add(sl);
      const tin = this.mat(new MeshStandardNodeMaterial({ roughness: 0.45, metalness: 1 }));
      tin.colorNode = mix(color(0x6d7076), color(0x55585e), mx_noise_float(positionLocal.mul(60)).mul(0.5).add(0.5));
      const body = new Mesh(new BoxGeometry(0.15, 0.05, 0.24), tin); body.position.y = 0.045;
      const inner = new Mesh(new BoxGeometry(0.14, 0.046, 0.23), this.mat(new MeshStandardNodeMaterial({ color: 0x3a3c40, roughness: 0.5, metalness: 0.6 }))); inner.position.y = 0.05;
      const lid = new Mesh(new BoxGeometry(0.15, 0.004, 0.12), tin); lid.position.set(0, 0.095, 0.16); lid.rotation.x = 0.9;
      const label = new Mesh(new PlaneGeometry(0.13, 0.03), this.mat(new MeshStandardNodeMaterial({ color: 0x1f4f8a, roughness: 0.6 }))); label.position.set(0, 0.045, 0.1205);
      this.cart.add(body, inner, lid, label);
      const brass = this.mat(new MeshStandardNodeMaterial({ color: 0xb08a3e, roughness: 0.4, metalness: 1 }));
      for (const [x, z] of [[-0.045, -0.08], [0.045, -0.08], [-0.045, 0.08], [0.045, 0.08]]) {
        const w = new Mesh(new CylinderGeometry(0.018, 0.018, 0.006, 14), brass); w.rotation.z = Math.PI / 2; w.position.set(x * 1.1, 0.02, z); this.cart.add(w);
      }
      this.cart.position.copy(this.cartAt ? b : a).add(new Vector3(0, floorY + 0.012, 0));
      this.cart.rotation.set(-pitch, yaw, 0, 'YXZ');
      this.root.add(this.cart);
    }
    this.root.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } });
  }

  /** Rail heading (yaw, pitch) from the nest end toward the sewer. */
  railDir() { const d = this.railB.clone().sub(this.railA).normalize(); return { yaw: Math.atan2(d.x, d.z), pitch: Math.asin(d.y), d }; }

  setPantry(n: number) {
    if (!this.pantryWorms) return;
    const P = this.pantry, m = new Matrix4(), q = new Quaternion(), e = new Euler(), s = new Vector3(1, 1, 1), p = new Vector3();
    const k = Math.min(24, n);
    let seed = 7;
    const r = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    for (let i = 0; i < k; i++) {
      const a = r() * 6.3, rr = Math.sqrt(r()) * 0.12;
      const x = P.x - 0.15 + Math.cos(a) * rr, z = P.z + 0.15 + Math.sin(a) * rr;
      p.set(x, this.floorAt(x, P.y + 0.3, z) + 0.007 + (i / 24) * 0.03, z);
      e.set((r() - 0.5) * 0.6, r() * 6.3, (r() - 0.5) * 0.6);
      this.pantryWorms.setMatrixAt(i, m.compose(p, q.setFromEuler(e), s));
    }
    this.pantryWorms.count = k;
    this.pantryWorms.instanceMatrix.needsUpdate = true;
  }

  setHaul(n: number) {
    const H = this.home, pile = this.haulPile!, m = new Matrix4(), q = new Quaternion(), e = new Euler(), s = new Vector3(1, 1, 1), p = new Vector3();
    const k = Math.min(40, n * 3);
    let seed = 11;
    const r = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    const cx = H.x + 0.42, cz = H.z - 0.2;
    for (let i = 0; i < k; i++) {
      const a = r() * 6.3, rr = Math.sqrt(r()) * (0.05 + k * 0.002);
      const x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
      p.set(x, this.floorAt(x, H.y, z) + 0.004 + (1 - rr / 0.13) * i * 0.0012, z);
      e.set((r() - 0.5) * 0.9, r() * 6, (r() - 0.5) * 0.9);
      pile.setMatrixAt(i, m.compose(p, q.setFromEuler(e), s));
    }
    pile.count = k;
    pile.instanceMatrix.needsUpdate = true;
  }

  /** Show up to three of the crew in the burrow: working ones dig at the walls, resting ones sleep in the leaves. */
  setCrew(list: Digger[]) {
    const show = list.slice(0, 3);
    while (this.crew.length > show.length) { const c = this.crew.pop()!; this.root.remove(c.m.root); c.m.dispose(); }
    show.forEach((d, i) => {
      let c = this.crew[i];
      if (!c || c.d.id !== d.id) {
        if (c) { this.root.remove(c.m.root); c.m.dispose(); }
        c = { m: new Mole({ shade: d.shade }), d, t: i * 1.7 };
        c.m.root.scale.setScalar(1.05);
        c.m.root.traverse((o) => { if (o.isMesh) o.castShadow = false; });
        this.crew[i] = c; this.root.add(c.m.root);
      }
      c.d = d;
      const room = this.tier >= 4 ? this.hq : this.home, rr = this.tier >= 4 ? 0.72 : 0.5;
      const a = (this.tier >= 4 ? [-0.9, Math.PI / 2 + 0.2, Math.PI + 0.9] : [-2.2, -0.9, 0.4])[i];
      const work = !!d.site;
      const x = room.x + Math.cos(a) * rr * (work ? 1.05 : 1), z = room.z + Math.sin(a) * rr * (work ? 1.0 : 0.85);
      c.m.root.position.set(x, this.floorAt(x, room.y + 0.3, z), z);
      // workers face the wall (digging it wider), sleepers face the middle
      c.m.root.rotation.set(0, Math.atan2(Math.cos(a), Math.sin(a)) + (work ? 0 : Math.PI), 0);
      c.m.root.userData.work = work;
    });
  }

  update(dt: number, near: Vector3) {
    this.t += dt;
    for (const c of this.crew) {
      c.t += dt;
      const show = c.m.root.position.distanceTo(near) < 8;
      c.m.root.visible = show;
      if (!show) continue;
      const work = c.m.root.userData.work;
      c.m.dig = work ? Math.max(0, Math.sin(c.t * 0.9)) : 0;
      c.m.walk = 0;
      c.m.update(work ? dt : dt * 0.25);
    }
  }

  dispose() {
    for (const c of this.crew) c.m.dispose();
    this.root.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    for (const m of this.mats) m.dispose();
  }
}
