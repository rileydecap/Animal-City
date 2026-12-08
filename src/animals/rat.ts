// @ts-nocheck -- TSL node typings are stricter than the runtime here
// A brown rat (Rattus norvegicus): coarse grizzled fur, blunt snout, thin pink
// ears, a long scaly tail. The Duke wears a bottle-cap crown and a monocle.
// Origin between the feet, facing +z, ~0.24 m head and body before scaling.
import { Group, Mesh, SphereGeometry, ConeGeometry, CylinderGeometry, LatheGeometry, TubeGeometry, CatmullRomCurve3, TorusGeometry, CircleGeometry, MeshStandardNodeMaterial, MeshPhysicalNodeMaterial, Vector2, Vector3 } from 'three/webgpu';
import { positionLocal, mx_noise_float, mix, color, sin, smoothstep, uv, fract } from 'three/tsl';

export class Rat {
  readonly root = new Group();
  private body = new Group();
  private head = new Group();
  private tail: Mesh;
  private t = Math.random() * 10;
  /** 0..1 how animated (talking, gesturing). */
  talk = 0;

  constructor(opts: { crown?: boolean; monocle?: boolean; tint?: number } = {}) {
    const fur = new MeshPhysicalNodeMaterial({ roughness: 0.92, sheen: 0.3, sheenRoughness: 0.8 });
    const n = mx_noise_float(positionLocal.mul(260)).mul(0.5).add(0.5), n2 = mx_noise_float(positionLocal.mul(40)).mul(0.5).add(0.5);
    // agouti: brown tips over grey underfur, paler belly
    fur.colorNode = mix(mix(color(opts.tint ?? 0x3e3226), color(0x6a5a46), n.mul(0.7)), color(0x8a8070), smoothstep(0.02, -0.03, positionLocal.y).mul(0.6)).mul(n2.mul(0.2).add(0.9));
    fur.sheenColorNode = color(0x8a7a66);
    const skin = new MeshStandardNodeMaterial({ roughness: 0.75 });
    skin.colorNode = color(0xc08a84).mul(mx_noise_float(positionLocal.mul(120)).mul(0.08).add(0.95));
    const tailMat = new MeshStandardNodeMaterial({ roughness: 0.55 });
    tailMat.colorNode = color(0xa8807a).mul(smoothstep(0.3, 0.5, fract(uv().x.mul(160))).mul(0.15).add(0.85));
    const eyeMat = new MeshPhysicalNodeMaterial({ color: 0x050302, roughness: 0.05, clearcoat: 1 });

    this.root.add(this.body);
    const torso = new Mesh(new LatheGeometry([[0, -0.13], [0.04, -0.12], [0.062, -0.07], [0.068, 0.0], [0.058, 0.06], [0.04, 0.1], [0, 0.11]].map(([r, y]) => new Vector2(r, y)), 22), fur);
    torso.rotation.x = Math.PI / 2; torso.scale.set(1, 1, 0.85); torso.position.y = 0.065;
    this.body.add(torso);
    // head: a blunt wedge with the snout
    this.head.position.set(0, 0.085, 0.1); this.body.add(this.head);
    const skull = new Mesh(new SphereGeometry(0.042, 18, 14), fur); skull.scale.set(0.9, 0.85, 1.15); this.head.add(skull);
    const snout = new Mesh(new ConeGeometry(0.03, 0.07, 16), fur); snout.rotation.x = Math.PI / 2; snout.position.set(0, -0.008, 0.055); snout.scale.set(1, 0.8, 1); this.head.add(snout);
    const nose = new Mesh(new SphereGeometry(0.008, 10, 8), skin); nose.position.set(0, -0.006, 0.09); this.head.add(nose);
    for (const sd of [-1, 1]) {
      const eye = new Mesh(new SphereGeometry(0.0075, 10, 8), eyeMat); eye.position.set(sd * 0.024, 0.012, 0.03); this.head.add(eye);
      const ear = new Mesh(new CircleGeometry(0.02, 16), skin); ear.position.set(sd * 0.03, 0.035, -0.01); ear.rotation.set(-0.2, sd * 0.5, 0); ear.scale.set(1, 1.1, 1); this.head.add(ear);
      (ear.material as any).side = 2;
      for (let w = 0; w < 3; w++) { const wh = new Mesh(new CylinderGeometry(0.0004, 0.0008, 0.06, 3), new MeshStandardNodeMaterial({ color: 0x2a2420, roughness: 0.5 })); wh.position.set(sd * 0.03, -0.006 + w * 0.004, 0.075); wh.rotation.set(0, 0, sd * (1.3 + w * 0.12)); this.head.add(wh); }
      // feet
      for (const fz of [0.07, -0.07]) { const f = new Mesh(new SphereGeometry(0.014, 10, 8), skin); f.scale.set(0.8, 0.4, 1.6); f.position.set(sd * 0.035, 0.006, fz); this.body.add(f); }
    }
    // the tail: as long as the body, tapering, scaly rings
    const pts = [0, 1, 2, 3, 4, 5].map((i) => new Vector3(Math.sin(i * 0.9) * 0.04, 0.03 - Math.min(i, 2) * 0.012, -0.12 - i * 0.045));
    const tg = new TubeGeometry(new CatmullRomCurve3(pts), 40, 0.009, 8, false);
    const pa = tg.attributes.position, u = tg.attributes.uv, c = new Vector3(), curve = new CatmullRomCurve3(pts), v = new Vector3();
    for (let i = 0; i < pa.count; i++) { const k = u.getX(i); curve.getPointAt(k, c); v.fromBufferAttribute(pa, i).sub(c).multiplyScalar(1 - k * 0.8); pa.setXYZ(i, c.x + v.x, c.y + v.y, c.z + v.z); }
    tg.computeVertexNormals();
    this.tail = new Mesh(tg, tailMat); this.body.add(this.tail);
    if (opts.crown) {
      // a bottle-cap crown: crimped gold rim, worn at an angle
      const gold = new MeshPhysicalNodeMaterial({ roughness: 0.28, metalness: 1 });
      gold.colorNode = mix(color(0xb8902c), color(0xe8c860), sin(positionLocal.y.mul(300)).mul(0.5).add(0.5));
      const cap = new Mesh(new CylinderGeometry(0.032, 0.034, 0.012, 21, 1, true), gold);
      const top = new Mesh(new CircleGeometry(0.032, 21), gold); top.rotation.x = -Math.PI / 2; top.position.y = 0.006; cap.add(top);
      for (let i = 0; i < 21; i++) { const a = (i / 21) * Math.PI * 2; const pt = new Mesh(new ConeGeometry(0.004, 0.012, 4), gold); pt.position.set(Math.cos(a) * 0.034, -0.009, Math.sin(a) * 0.034); pt.rotation.x = Math.PI; cap.add(pt); }
      cap.rotation.set(-0.25, 0, 0.3); cap.position.set(0.006, 0.046, -0.006);
      this.head.add(cap);
    }
    if (opts.monocle) {
      const brass = new MeshStandardNodeMaterial({ color: 0xc8a050, roughness: 0.25, metalness: 1 });
      const ring = new Mesh(new TorusGeometry(0.011, 0.0016, 6, 18), brass); ring.position.set(0.024, 0.012, 0.038); ring.rotation.y = 0.35; this.head.add(ring);
      const glass = new Mesh(new CircleGeometry(0.011, 18), new MeshPhysicalNodeMaterial({ color: 0xffffff, roughness: 0, transmission: 0.9, transparent: true, opacity: 0.35 })); glass.position.copy(ring.position); glass.rotation.y = 0.35; this.head.add(glass);
      const chain = new Mesh(new CylinderGeometry(0.0007, 0.0007, 0.07, 4), brass); chain.position.set(0.034, -0.02, 0.03); chain.rotation.z = 0.3; this.head.add(chain);
    }
    this.root.traverse((o: any) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  }

  update(dt: number) {
    this.t += dt;
    const t = this.t, k = this.talk;
    this.head.rotation.x = Math.sin(t * 2.1) * 0.08 + Math.sin(t * 9) * 0.06 * k;
    this.head.rotation.y = Math.sin(t * 0.7) * 0.25;
    this.head.position.z = 0.1 + Math.sin(t * 13) * 0.003; // sniffing
    this.body.position.y = Math.sin(t * 1.6) * 0.002;
    this.tail.rotation.y = Math.sin(t * 1.3) * 0.25;
  }

  dispose() {
    const mats = new Set<any>();
    this.root.traverse((o: any) => { if (o.isMesh) { o.geometry.dispose(); mats.add(o.material); } });
    for (const m of mats) m.dispose();
  }
}
