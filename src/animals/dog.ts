// @ts-nocheck -- TSL node typings are stricter than the runtime here
// A scruffy rescue mutt (terrier cross): wiry tan-and-grey coat, darker saddle,
// a pale chest blaze, one ear up and one flopped, a wet black nose, brown eyes
// with a catchlight, and a long feathered tail that wags. Origin between the
// feet, facing +z, ~0.5 m at the shoulder.
import { Group, Mesh, LatheGeometry, SphereGeometry, CylinderGeometry, CapsuleGeometry, ConeGeometry, TorusGeometry, BoxGeometry, MeshStandardNodeMaterial, MeshPhysicalNodeMaterial, Vector2 } from 'three/webgpu';
import { positionLocal, mx_noise_float, mix, color, vec3, float, smoothstep, abs, sin } from 'three/tsl';

const lathe = (pts: Array<[number, number]>, seg = 20) => new LatheGeometry(pts.map(([r, y]) => new Vector2(r, y)), seg);

export class Dog {
  readonly root = new Group();
  private body = new Group();
  private head = new Group();
  private jaw = new Group();
  private tail = new Group();
  private tailSegs: Group[] = [];
  private legs: Array<{ hip: Group; knee: Group; front: boolean; side: number }> = [];
  private ears: Group[] = [];
  /** Things carried in the mouth go here. */
  readonly mouth = new Group();
  private t = Math.random() * 10;
  private wagT = 0;
  /** 0..1 walking, 0..1 trotting faster, 0..1 crouched sneak, 0..1 sitting, 0..1 tail wag, 0..1 carrying (jaw closed on something). */
  walk = 0; run = 0; sneak = 0; sit = 0; wag = 0.4; carry = 0;
  /** Head turn toward something (radians, yaw). */
  look = 0;

  constructor() {
    // wiry coat: tan with grey ticking, a darker saddle along the back, pale belly and chest
    const coat = new MeshPhysicalNodeMaterial({ roughness: 0.88, sheen: 0.6, sheenRoughness: 0.7 });
    const p = positionLocal;
    const n = mx_noise_float(p.mul(160)).mul(0.5).add(0.5);
    const wisps = mx_noise_float(p.mul(vec3(40, 220, 40))).mul(0.5).add(0.5);
    const base = mix(color(0x8a6a48), color(0xb08a5e), n.mul(0.6).add(wisps.mul(0.4)));
    coat.colorNode = base;
    coat.sheenColorNode = vec3(0.35, 0.3, 0.25);
    // the barrel's own coat: a dark grizzled saddle on top, a pale belly (its local -z is up)
    const torsoM = new MeshPhysicalNodeMaterial({ roughness: 0.88, sheen: 0.6, sheenRoughness: 0.7 });
    const up = p.z.negate();
    const saddle = smoothstep(0.03, 0.09, up.add(mx_noise_float(p.mul(30)).mul(0.03)));
    const belly = smoothstep(-0.04, -0.09, up);
    torsoM.colorNode = mix(mix(base, mix(color(0x3a3430), color(0x5c534c), n), saddle.mul(0.85)), color(0xd8ccb8), belly.mul(0.8));
    torsoM.sheenColorNode = vec3(0.35, 0.3, 0.25);
    const muzzleM = new MeshPhysicalNodeMaterial({ roughness: 0.85, sheen: 0.5, sheenRoughness: 0.7 });
    muzzleM.colorNode = mix(color(0xcdbb9e), color(0x9c7f5c), mx_noise_float(p.mul(220)).mul(0.5).add(0.5).mul(0.6));
    const nose = new MeshPhysicalNodeMaterial({ color: 0x0d0b0b, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.15 });
    const eyeM = new MeshPhysicalNodeMaterial({ color: 0x2a1608, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.02 });
    const pad = new MeshStandardNodeMaterial({ color: 0x1c1816, roughness: 0.7 });
    const tongue = new MeshStandardNodeMaterial({ color: 0xc8606a, roughness: 0.35 });
    const collarM = new MeshStandardNodeMaterial({ color: 0x8c1f22, roughness: 0.55 });
    const brass = new MeshStandardNodeMaterial({ color: 0xc9a14a, roughness: 0.3, metalness: 1 });

    this.root.add(this.body);
    this.body.position.y = 0.44;
    // barrel: lathe along z, deep chest, tucked waist
    const torso = new Mesh(lathe([[0, 0], [0.07, 0.02], [0.105, 0.08], [0.115, 0.17], [0.125, 0.3], [0.13, 0.4], [0.12, 0.47], [0.09, 0.52], [0, 0.55]], 24), torsoM);
    torso.rotation.x = Math.PI / 2; torso.position.set(0, 0, -0.27); torso.scale.set(0.95, 1, 1.1);
    this.body.add(torso);
    // scruff: a few tufts along the back and the chest
    for (let i = 0; i < 9; i++) {
      const tuft = new Mesh(new ConeGeometry(0.018, 0.05, 5), coat);
      tuft.position.set((i % 2 ? 0.02 : -0.02), 0.115 + Math.sin(i) * 0.008, -0.2 + i * 0.045); tuft.rotation.x = -1.1 + (i % 3) * 0.15; this.body.add(tuft);
    }
    // neck and head
    const neck = new Mesh(new CapsuleGeometry(0.07, 0.1, 6, 14), coat); neck.position.set(0, 0.08, 0.25); neck.rotation.x = 0.7; this.body.add(neck);
    this.head.position.set(0, 0.17, 0.32); this.body.add(this.head);
    const skull = new Mesh(new SphereGeometry(0.085, 22, 16), coat); skull.scale.set(1, 0.9, 1.08); this.head.add(skull);
    const muzzle = new Mesh(new CapsuleGeometry(0.048, 0.07, 6, 14), muzzleM); muzzle.rotation.x = Math.PI / 2; muzzle.position.set(0, -0.025, 0.1); muzzle.scale.set(1, 0.82, 1); this.head.add(muzzle);
    const beard = new Mesh(new ConeGeometry(0.035, 0.05, 6), muzzleM); beard.rotation.x = Math.PI; beard.position.set(0, -0.07, 0.11); this.head.add(beard);
    const nz = new Mesh(new SphereGeometry(0.022, 14, 10), nose); nz.scale.set(1.25, 0.85, 0.9); nz.position.set(0, -0.012, 0.17); this.head.add(nz);
    this.jaw.position.set(0, -0.05, 0.06); this.head.add(this.jaw);
    const jawM = new Mesh(new CapsuleGeometry(0.03, 0.06, 4, 10), muzzleM); jawM.rotation.x = Math.PI / 2; jawM.position.set(0, -0.005, 0.05); jawM.scale.set(1, 0.6, 1); this.jaw.add(jawM);
    const tg = new Mesh(new SphereGeometry(0.025, 10, 6), tongue); tg.scale.set(0.9, 0.3, 1.4); tg.position.set(0, 0.005, 0.06); this.jaw.add(tg);
    this.mouth.position.set(0, 0.0, 0.11); this.jaw.add(this.mouth);
    for (const sd of [-1, 1]) {
      const eye = new Mesh(new SphereGeometry(0.014, 14, 10), eyeM); eye.position.set(sd * 0.04, 0.018, 0.07); this.head.add(eye);
      const brow = new Mesh(new CapsuleGeometry(0.008, 0.02, 4, 6), coat); brow.rotation.z = Math.PI / 2 + sd * 0.25; brow.position.set(sd * 0.04, 0.04, 0.066); this.head.add(brow);
      // ears: right one pricked, left one flopped over
      const ear = new Group(); ear.position.set(sd * 0.055, 0.06, -0.01); this.head.add(ear); this.ears.push(ear);
      const flap = new Mesh(new ConeGeometry(0.035, 0.09, 4, 1), coat); flap.scale.set(1, 1, 0.3); flap.position.y = 0.04; ear.add(flap);
      ear.rotation.set(sd < 0 ? 0.2 : -0.1, 0, sd < 0 ? 1.9 : -0.25);
    }
    // collar with a brass tag
    const col = new Mesh(new TorusGeometry(0.066, 0.011, 8, 28), collarM); col.position.set(0, 0.1, 0.27); col.rotation.x = 0.85; this.body.add(col);
    const tag = new Mesh(new CylinderGeometry(0.014, 0.014, 0.003, 14), brass); tag.position.set(0, 0.035, 0.31); tag.rotation.x = 0.4; this.body.add(tag);
    // legs: shoulder/hip pivot, knee pivot, paw
    for (const [front, side] of [[true, -1], [true, 1], [false, -1], [false, 1]] as const) {
      const hip = new Group(); hip.position.set(side * 0.07, -0.02, front ? 0.17 : -0.2); this.body.add(hip);
      const upper = new Mesh(lathe([[0, -0.2], [0.03, -0.19], [0.038, -0.1], [front ? 0.045 : 0.055, 0.0], [0, 0.04]], 12), coat); hip.add(upper);
      const knee = new Group(); knee.position.y = -0.2; hip.add(knee);
      const lower = new Mesh(lathe([[0, -0.22], [0.024, -0.21], [0.026, -0.1], [0.03, 0.0], [0, 0.02]], 12), coat); knee.add(lower);
      const paw = new Mesh(new SphereGeometry(0.034, 12, 8), coat); paw.scale.set(1, 0.6, 1.35); paw.position.set(0, -0.215, 0.015); knee.add(paw);
      const pd = new Mesh(new SphereGeometry(0.02, 8, 6), pad); pd.scale.set(1.1, 0.3, 1.2); pd.position.set(0, -0.233, 0.012); knee.add(pd);
      this.legs.push({ hip, knee, front, side });
    }
    // tail: five segments that curve and wag, feathered
    this.tail.position.set(0, 0.07, -0.28); this.body.add(this.tail);
    let parent: Group = this.tail;
    for (let i = 0; i < 5; i++) {
      const seg = new Group(); seg.position.z = i ? -0.05 : 0; parent.add(seg);
      const m = new Mesh(new CapsuleGeometry(0.02 - i * 0.002, 0.04, 4, 8), coat); m.rotation.x = Math.PI / 2; m.position.z = -0.025; seg.add(m);
      this.tailSegs.push(seg); parent = seg;
    }
    this.root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  }

  update(dt: number) {
    const sp = 1 + this.run * 0.8;
    this.t += dt * (this.walk > 0.05 ? 9 * sp * (1 - this.sneak * 0.45) : 2);
    const t = this.t, w = this.walk * (1 - this.sit), s = this.sit, k = this.sneak;
    // trot: diagonal pairs move together
    this.legs.forEach((L, i) => {
      const ph = t + (i === 0 || i === 3 ? 0 : Math.PI);
      const swing = Math.sin(ph) * (0.55 + this.run * 0.25) * w;
      L.hip.rotation.x = swing;
      L.knee.rotation.x = (L.front ? 0.15 : -0.35) * Math.max(0, Math.sin(ph + 1.2)) * w * 1.6 + (L.front ? 0 : 0.1);
      // sitting: hind legs fold, front legs straight
      if (!L.front) { L.hip.rotation.x += -1.25 * s; L.knee.rotation.x += 1.9 * s; }
      if (L.front) L.hip.rotation.x += 0.12 * s;
      // sneaking: elbows bent
      L.knee.rotation.x += (L.front ? -0.5 : 0.6) * k;
      L.hip.rotation.x += (L.front ? 0.3 : -0.35) * k;
    });
    this.body.position.y = 0.44 - k * 0.1 - s * 0.1 + Math.abs(Math.sin(t)) * 0.012 * w;
    this.body.rotation.x = -s * 0.55 + k * 0.03 + Math.sin(t * 2) * 0.01 * w;
    this.body.position.z = -s * 0.05;
    // head: level when sneaking, up when sitting, nods with the trot
    this.head.rotation.x = -k * 0.35 + s * 0.35 + Math.sin(t * 2) * 0.04 * w;
    this.head.rotation.y = this.look;
    this.jaw.rotation.x = this.carry ? 0.08 : 0.18 + Math.sin(this.t * 0.7) * 0.05;
    this.ears[1].rotation.x = -0.1 - k * 0.6 + Math.sin(t * 2) * 0.05 * w;
    this.ears[0].rotation.z = 1.9 + Math.sin(t * 2 + 1) * 0.12 * w + k * 0.4;
    // tail: wags side to side, held low when sneaking, high when happy
    this.wagT += dt * (10 + this.wag * 8);
    const wag = this.wag * (1 - k * 0.8);
    this.tailSegs.forEach((sg, i) => {
      sg.rotation.y = Math.sin(this.t * 2.2 + i * 0.5) * 0.35 * wag + Math.sin(this.wagT + i * 0.4) * 0.28 * wag;
      sg.rotation.x = (i ? 0.18 : -0.9 + k * 1.3 - s * 0.4) * (1 - k * 0.3);
    });
  }

  dispose() {
    const mats = new Set<any>();
    this.root.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); mats.add(o.material); } });
    for (const m of mats) m.dispose();
  }
}
