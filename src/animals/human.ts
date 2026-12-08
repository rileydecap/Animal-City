// @ts-nocheck -- TSL node typings are stricter than the runtime here
// A market trader seen from a mole's height: worn leather boots, corduroy
// trousers, a canvas apron, a cable-knit jumper and a push broom. Built from
// lathed limbs so the silhouette reads at ground level, where the mole sees
// mostly boots and trouser legs. Origin between the feet, facing +z, ~1.76 m.
import { MathUtils, Group, Mesh, LatheGeometry, SphereGeometry, CylinderGeometry, BoxGeometry, CapsuleGeometry, PlaneGeometry, MeshStandardNodeMaterial, MeshPhysicalNodeMaterial, Vector2, DoubleSide, BufferGeometry } from 'three/webgpu';
import { positionLocal, mx_noise_float, mix, color, vec3, float, sin, fract, smoothstep, uv, abs } from 'three/tsl';

const lathe = (pts: Array<[number, number]>, seg = 18) => new LatheGeometry(pts.map(([r, y]) => new Vector2(r, y)), seg);

export interface HumanLook { trousers: number; jumper: number; apron: number; hair: number; skin: number; /** no apron, no broom, no cap: for the dog's family */ home?: boolean; hairLong?: boolean }

export class Human {
  readonly root = new Group();
  readonly broom = new Group();
  private grip = new Group();
  private hips = new Group();
  private legs: Array<{ thigh: Group; shin: Group; foot: Group }> = [];
  private arms: Array<{ upper: Group; fore: Group }> = [];
  private torso = new Group();
  private head = new Group();
  private t = Math.random() * 10;
  /** 0..1 walk blend and the stride phase speed. */
  walk = 0;
  /** 0..1: broom raised and swiping at the ground ahead. */
  swing = 0;
  /** 0..1: sitting on a chair or sofa (hips at seat height ~0.45 m). */
  sit = 0;
  private home = false;

  constructor(look: HumanLook) {
    this.home = !!look.home;
    // corduroy: fine vertical wales and wear at the knees
    const cord = new MeshStandardNodeMaterial({ roughness: 0.92 });
    const wale = sin(positionLocal.x.mul(900).add(positionLocal.z.mul(900))).mul(0.5).add(0.5);
    cord.colorNode = color(look.trousers).mul(wale.mul(0.18).add(0.82)).mul(mx_noise_float(positionLocal.mul(30)).mul(0.12).add(0.94));
    // cable-knit wool
    const knit = new MeshStandardNodeMaterial({ roughness: 1 });
    const rib = abs(sin(positionLocal.x.mul(140).add(sin(positionLocal.y.mul(60)).mul(1.6)))).mul(0.25).add(0.75);
    knit.colorNode = color(look.jumper).mul(rib).mul(mx_noise_float(positionLocal.mul(220)).mul(0.1).add(0.95));
    const canvas = new MeshStandardNodeMaterial({ roughness: 0.95, side: DoubleSide });
    canvas.colorNode = color(look.apron).mul(mx_noise_float(positionLocal.mul(60)).mul(0.15).add(0.92)).mul(smoothstep(0.0, 0.2, uv().y).mul(0.15).add(0.85));
    // oiled leather boots, scuffed at the toe
    const leather = new MeshPhysicalNodeMaterial({ roughness: 0.55, clearcoat: 0.3, clearcoatRoughness: 0.5 });
    leather.colorNode = mix(color(0x2c1a10), color(0x5a3a22), mx_noise_float(positionLocal.mul(40)).mul(0.5).add(0.5).mul(0.5));
    const sole = new MeshStandardNodeMaterial({ color: 0x1c1a18, roughness: 0.8 });
    const skin = new MeshPhysicalNodeMaterial({ roughness: 0.55, sheen: 0.3, sheenRoughness: 0.6 });
    skin.colorNode = color(look.skin).mul(mx_noise_float(positionLocal.mul(50)).mul(0.06).add(0.97));
    const hair = new MeshStandardNodeMaterial({ roughness: 0.7 });
    hair.colorNode = color(look.hair).mul(sin(positionLocal.y.mul(400).add(positionLocal.x.mul(90))).mul(0.12).add(0.88));

    this.root.add(this.hips);
    this.hips.position.y = 0.93;
    // pelvis under the apron
    const pelvis = new Mesh(new SphereGeometry(0.17, 18, 12), cord); pelvis.scale.set(1.05, 0.62, 0.72); pelvis.position.y = 0.02; this.hips.add(pelvis);
    for (const sd of [-1, 1]) {
      const thigh = new Group(); thigh.position.set(sd * 0.095, 0, 0); this.hips.add(thigh);
      const tg = new Mesh(lathe([[0.0, -0.46], [0.058, -0.45], [0.066, -0.38], [0.078, -0.2], [0.088, -0.05], [0.082, 0.04], [0.0, 0.05]]), cord); thigh.add(tg);
      const shin = new Group(); shin.position.y = -0.44; thigh.add(shin);
      // trouser leg: wider at the hem, a little break over the boot
      const sg = new Mesh(lathe([[0.0, -0.43], [0.062, -0.43], [0.058, -0.36], [0.06, -0.2], [0.064, -0.1], [0.06, 0.0], [0.0, 0.02]]), cord); shin.add(sg);
      const foot = new Group(); foot.position.y = -0.43; shin.add(foot);
      // boot: shaft, rounded toe box, heel, sole
      const shaft = new Mesh(lathe([[0.0, 0.0], [0.05, 0.0], [0.052, 0.07], [0.056, 0.12], [0.0, 0.125]]), leather); shaft.position.y = -0.04; foot.add(shaft);
      const toe = new Mesh(new CapsuleGeometry(0.048, 0.15, 6, 14), leather); toe.rotation.x = Math.PI / 2; toe.scale.set(1.05, 1, 0.78); toe.position.set(0, -0.045, 0.07); foot.add(toe);
      const so = new Mesh(new BoxGeometry(0.1, 0.022, 0.29), sole); so.position.set(0, -0.085, 0.065); foot.add(so);
      const heel = new Mesh(new BoxGeometry(0.085, 0.03, 0.07), sole); heel.position.set(0, -0.08, -0.04); foot.add(heel);
      // laces: a few pale crossings on the tongue
      for (let i = 0; i < 4; i++) { const l = new Mesh(new BoxGeometry(0.05, 0.004, 0.006), new MeshStandardNodeMaterial({ color: 0xb8a88a, roughness: 0.9 })); l.position.set(0, -0.005 + i * 0.022, 0.05 - i * 0.004); l.rotation.y = (i % 2 ? 0.35 : -0.35); foot.add(l); }
      this.legs.push({ thigh, shin, foot });
    }
    // torso and jumper
    this.torso.position.y = 0.05; this.hips.add(this.torso);
    const tor = new Mesh(lathe([[0.0, 0.0], [0.155, 0.0], [0.16, 0.12], [0.175, 0.3], [0.19, 0.42], [0.17, 0.52], [0.09, 0.57], [0.0, 0.58]], 22), knit);
    tor.scale.set(1.08, 1, 0.7); this.torso.add(tor);
    const hem = new Mesh(new CylinderGeometry(0.158, 0.16, 0.05, 22), knit); hem.scale.set(1.08, 1, 0.72); hem.position.y = 0.0; this.torso.add(hem);
    // apron: bib and skirt, tied at the waist
    if (!look.home) {
      const skirt = new Mesh(curvedPanel(0.34, 0.5, 0.17), canvas); skirt.position.set(0, -0.48, 0.125); this.torso.add(skirt);
      const bib = new Mesh(curvedPanel(0.24, 0.3, 0.2), canvas); bib.position.set(0, 0.1, 0.135); this.torso.add(bib);
      const pocket = new Mesh(new BoxGeometry(0.2, 0.12, 0.006), canvas); pocket.position.set(0, -0.12, 0.165); this.torso.add(pocket);
    }
    // arms
    for (const sd of [-1, 1]) {
      const upper = new Group(); upper.position.set(sd * 0.2, 0.47, 0); this.torso.add(upper);
      const ug = new Mesh(lathe([[0.0, -0.3], [0.05, -0.3], [0.056, -0.15], [0.062, -0.02], [0.0, 0.03]]), knit); upper.add(ug);
      const fore = new Group(); fore.position.y = -0.29; upper.add(fore);
      const fg = new Mesh(lathe([[0.0, -0.26], [0.035, -0.26], [0.042, -0.12], [0.05, 0.0], [0.0, 0.02]]), knit); fore.add(fg);
      const hand = new Mesh(new SphereGeometry(0.045, 12, 10), skin); hand.scale.set(0.75, 1.2, 0.55); hand.position.y = -0.31; fore.add(hand);
      upper.rotation.z = sd * 0.08;
      this.arms.push({ upper, fore });
    }
    // neck, head and hair (rarely seen from the ground)
    this.head.position.y = 0.6; this.torso.add(this.head);
    const neck = new Mesh(new CylinderGeometry(0.05, 0.055, 0.1, 12), skin); neck.position.y = 0.0; this.head.add(neck);
    const skull = new Mesh(new SphereGeometry(0.1, 20, 16), skin); skull.scale.set(0.88, 1.12, 1); skull.position.y = 0.14; this.head.add(skull);
    const jaw = new Mesh(new SphereGeometry(0.07, 14, 10), skin); jaw.scale.set(1, 0.8, 1); jaw.position.set(0, 0.07, 0.03); this.head.add(jaw);
    const nose = new Mesh(new SphereGeometry(0.018, 8, 6), skin); nose.scale.set(0.8, 1.2, 1.2); nose.position.set(0, 0.13, 0.1); this.head.add(nose);
    const dark = new MeshStandardNodeMaterial({ color: 0x1a1210, roughness: 0.3 });
    for (const sd of [-1, 1]) {
      const eye = new Mesh(new SphereGeometry(0.011, 8, 6), dark); eye.position.set(sd * 0.033, 0.16, 0.086); this.head.add(eye);
      const brow = new Mesh(new BoxGeometry(0.03, 0.006, 0.008), hair); brow.position.set(sd * 0.034, 0.18, 0.092); brow.rotation.z = sd * -0.12; this.head.add(brow);
      const ear = new Mesh(new SphereGeometry(0.022, 8, 6), skin); ear.scale.set(0.45, 1, 0.8); ear.position.set(sd * 0.088, 0.14, 0.0); this.head.add(ear);
    }
    // a tweed flat cap
    const tweed = new MeshStandardNodeMaterial({ roughness: 0.95 });
    tweed.colorNode = mix(color(0x4a4238), color(0x6a5e4e), sin(positionLocal.x.mul(500).add(positionLocal.z.mul(500))).mul(0.5).add(0.5).mul(mx_noise_float(positionLocal.mul(300)).mul(0.5).add(0.5)));
    if (!look.home) {
      const crown = new Mesh(new SphereGeometry(0.112, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.42), tweed); crown.scale.set(0.95, 0.75, 1.12); crown.position.set(0, 0.19, 0.006); crown.rotation.x = 0.12; this.head.add(crown);
      const brim = new Mesh(new CylinderGeometry(0.085, 0.09, 0.008, 18, 1, false, -Math.PI / 2, Math.PI), tweed); brim.scale.set(1, 1, 0.75); brim.position.set(0, 0.19, 0.05); brim.rotation.x = 0.2; this.head.add(brim);
    }
    if (look.hairLong) {
      const back = new Mesh(new CapsuleGeometry(0.085, 0.14, 6, 14), hair); back.scale.set(1.1, 1, 0.6); back.position.set(0, 0.07, -0.05); this.head.add(back);
    }
    const hairCap = new Mesh(new SphereGeometry(0.106, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), hair); hairCap.scale.set(0.9, 1.1, 1.05); hairCap.position.set(0, 0.155, -0.008); this.head.add(hairCap);
    // push broom: ash handle, painted block, stiff bristles
    const wood = new MeshStandardNodeMaterial({ roughness: 0.6 });
    wood.colorNode = mix(color(0x9a7650), color(0xb89068), sin(positionLocal.y.mul(80).add(mx_noise_float(positionLocal.mul(20)).mul(4))).mul(0.5).add(0.5));
    const handle = new Mesh(new CylinderGeometry(0.013, 0.013, 1.35, 10), wood); handle.position.y = 0.675; this.broom.add(handle);
    const block = new Mesh(new BoxGeometry(0.42, 0.045, 0.06), wood); block.position.y = 0.0; this.broom.add(block);
    const straw = new MeshStandardNodeMaterial({ roughness: 0.9 });
    straw.colorNode = mix(color(0x2a2622), color(0x4a443c), fract(positionLocal.x.mul(260)).mul(0.6).add(mx_noise_float(positionLocal.mul(90)).mul(0.4)));
    const bristles = new Mesh(new BoxGeometry(0.4, 0.07, 0.05), straw); bristles.position.y = -0.055; this.broom.add(bristles);
    // held in the right hand: the handle runs through the fist, the head ~0.95 m further down
    this.broom.position.y = -0.95;
    this.grip.position.y = -0.31;
    this.grip.rotation.x = 0.6;
    this.grip.add(this.broom);
    if (!look.home) this.arms[1].fore.add(this.grip);
    this.root.traverse((o: any) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  }

  update(dt: number) {
    this.t += dt * (0.6 + this.walk * 1.4);
    const t = this.t, w = this.walk;
    this.legs.forEach((l, i) => {
      const ph = t * 5.2 + i * Math.PI;
      l.thigh.rotation.x = Math.sin(ph) * 0.42 * w;
      l.shin.rotation.x = Math.max(0, -Math.cos(ph)) * 0.7 * w + 0.03;
      l.foot.rotation.x = -Math.sin(ph) * 0.18 * w;
    });
    // weight shift when standing, bob when walking
    this.hips.position.y = 0.93 + Math.abs(Math.cos(t * 5.2)) * 0.02 * w;
    this.hips.rotation.z = Math.sin(t * 0.8) * 0.02 * (1 - w);
    this.torso.rotation.y = Math.sin(t * 5.2) * 0.06 * w;
    // left arm swings; right arm holds the broom (raised in a swipe)
    this.arms[0].upper.rotation.x = -Math.sin(t * 5.2) * 0.35 * w;
    this.arms[0].fore.rotation.x = -0.15 - 0.2 * w;
    const s = this.swing;
    this.arms[1].upper.rotation.x = this.home ? Math.sin(t * 5.2) * 0.35 * w : -0.55 - s * 0.6 + Math.sin(t * 14) * 0.25 * s;
    this.arms[1].fore.rotation.x = this.home ? -0.15 - 0.2 * w : -0.6 + s * 0.3;
    // sitting: thighs forward, shins down, hips at seat height, hands in the lap
    const c = this.sit;
    if (c > 0) {
      this.hips.position.y = MathUtils.lerp(this.hips.position.y, 0.5, c);
      for (const l of this.legs) { l.thigh.rotation.x = MathUtils.lerp(l.thigh.rotation.x, -1.45, c); l.shin.rotation.x = MathUtils.lerp(l.shin.rotation.x, 1.45, c); }
      for (const a of this.arms) { a.upper.rotation.x = MathUtils.lerp(a.upper.rotation.x, -0.45, c); a.fore.rotation.x = MathUtils.lerp(a.fore.rotation.x, -0.9, c); }
    }
    // short idle sweeps; in a swipe the wrist slaps the head down side to side
    this.grip.rotation.x = 0.6 + Math.sin(t * 3.1) * 0.06 * (1 - s) + s * Math.sin(t * 14) * 0.25;
    this.grip.rotation.z = Math.sin(t * 7) * 0.25 * s;
  }

  dispose() {
    const mats = new Set<any>();
    this.root.traverse((o: any) => { if (o.isMesh) { o.geometry.dispose(); mats.add(o.material); } });
    for (const m of mats) m.dispose();
  }
}

/** A canvas panel bent around the body: width, height, radius of the bend. */
function curvedPanel(w: number, h: number, r: number): BufferGeometry {
  const g = new PlaneGeometry(w, h, 10, 4);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), a = x / r;
    p.setXYZ(i, Math.sin(a) * r, p.getY(i), Math.cos(a) * r - r);
  }
  g.computeVertexNormals();
  return g;
}
