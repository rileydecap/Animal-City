// @ts-nocheck -- TSL node typings are stricter than the runtime here
// European mole: a velvet cylinder of near-black fur with a silvery sheen, no
// visible neck, a long naked pink snout with whiskers, eyes hidden in the fur,
// huge pink spade hands turned outward with pale claws, small hind feet and a
// short stubby tail. Origin between the feet, facing +z. ~0.3 m long (scaled up
// from life so it reads on a phone).
import { Group, Mesh, SphereGeometry, ConeGeometry, CylinderGeometry, LatheGeometry, CapsuleGeometry, CircleGeometry, BoxGeometry, TorusGeometry, MeshStandardNodeMaterial, MeshPhysicalNodeMaterial, Vector2, Vector3 } from 'three/webgpu';
import { positionLocal, mx_noise_float, mix, color, vec3, float, uniform } from 'three/tsl';

export class Mole {
  readonly root = new Group();
  private body = new Group();
  private hands: Group[] = [];
  private feet: Group[] = [];
  private snout: Group;
  private tail: Mesh;
  private t = 0;
  /** 0 = still, 1 = digging hard */
  dig = 0;
  /** 0..1 walking pace */
  walk = 0;

  private gear = new Group();
  private furMat: any;
  private skinMat: any;

  /** shade 0 = the usual near-black velvet; up to 1 = a browner, greyer mole (crew variety, same shader). */
  constructor(opts: { shade?: number } = {}) {
    // velvet: dark charcoal with a blue-grey sheen that shifts with the light
    const fur = new MeshPhysicalNodeMaterial({ roughness: 0.75, sheen: 1, sheenRoughness: 0.45 });
    const n = mx_noise_float(positionLocal.mul(220)).mul(0.5).add(0.5);
    const streak = mx_noise_float(positionLocal.mul(vec3(30, 30, 90))).mul(0.5).add(0.5);
    const shade = uniform(opts.shade ?? 0);
    fur.colorNode = mix(mix(color(0x17181b), color(0x2c2d31), n.mul(0.5).add(streak.mul(0.3))), mix(color(0x2e261f), color(0x4a3f35), n), shade.mul(0.55));
    this.furMat = fur;
    fur.sheenColorNode = vec3(0.26, 0.27, 0.32);
    const skin = new MeshStandardNodeMaterial({ roughness: 0.45 });
    skin.colorNode = mix(color(0xd99a95), color(0xc27a76), mx_noise_float(positionLocal.mul(80)).mul(0.5).add(0.5));
    const claw = new MeshStandardNodeMaterial({ color: 0xe8dcc4, roughness: 0.35 });
    this.skinMat = skin;

    // body: a lathe along z, fat in the middle, rounded rump, tapering into the head
    const prof = [[0, 0], [0.04, 0.004], [0.062, 0.025], [0.07, 0.07], [0.068, 0.12], [0.06, 0.17], [0.048, 0.21], [0.034, 0.24], [0.018, 0.262], [0, 0.27]].map(([r, y]) => new Vector2(r, y));
    const torso = new Mesh(new LatheGeometry(prof, 32), fur);
    torso.rotation.x = Math.PI / 2; // lathe y -> world +z
    torso.position.set(0, 0.07, -0.13);
    torso.scale.set(1.05, 1, 0.92); // a little wider than tall
    this.body.add(torso);
    this.root.add(this.body);

    // snout: a long naked pink cone with a blunt nose pad, whiskers fanning out
    this.snout = new Group();
    this.snout.position.set(0, 0.062, 0.13);
    const sn = new Mesh(new CylinderGeometry(0.008, 0.017, 0.06, 14), skin);
    sn.rotation.x = Math.PI / 2; sn.position.z = 0.026;
    this.snout.add(sn);
    const pad = new Mesh(new SphereGeometry(0.0095, 12, 8), skin); pad.position.z = 0.056; pad.scale.set(1, 0.85, 0.6); this.snout.add(pad);
    for (const sd of [-1, 1]) {
      const nos = new Mesh(new SphereGeometry(0.0022, 6, 4), new MeshStandardNodeMaterial({ color: 0x5a2a28, roughness: 0.5 })); nos.position.set(sd * 0.004, 0.001, 0.061); this.snout.add(nos);
      for (let w = 0; w < 5; w++) {
        const wh = new Mesh(new CylinderGeometry(0.0003, 0.0006, 0.035, 3), new MeshStandardNodeMaterial({ color: 0xe9e4da, roughness: 0.4 }));
        const piv = new Group(); piv.position.set(sd * 0.008, 0, 0.02 + w * 0.006);
        piv.rotation.set(0.2 - w * 0.08, 0, sd * (Math.PI / 2 - 0.4 + w * 0.06));
        wh.position.y = 0.017; piv.add(wh); this.snout.add(piv);
      }
      // eyes: tiny black beads almost lost in the fur
      const eye = new Mesh(new SphereGeometry(0.003, 8, 6), new MeshStandardNodeMaterial({ color: 0x050505, roughness: 0.1 }));
      eye.position.set(sd * 0.022, 0.078, 0.105); this.root.add(eye);
    }
    this.root.add(this.snout);

    // spade hands: broad pink palms rotated outward, five claws each, on short fur-covered arms
    for (const sd of [-1, 1]) {
      const arm = new Group();
      arm.position.set(sd * 0.05, 0.045, 0.07);
      const up = new Mesh(new CapsuleGeometry(0.016, 0.02, 4, 8), fur); up.rotation.z = sd * 1.2; up.position.x = sd * 0.012; arm.add(up);
      const hand = new Group(); hand.position.set(sd * 0.035, -0.012, 0.012);
      const palm = new Mesh(new SphereGeometry(0.03, 16, 12), skin); palm.scale.set(0.95, 0.35, 1.05); hand.add(palm);
      for (let k = 0; k < 5; k++) {
        const c = new Mesh(new ConeGeometry(0.0045, 0.022, 6), claw);
        const a = -0.7 + k * 0.35;
        c.position.set(Math.sin(a) * 0.026 + sd * 0.004, 0, Math.cos(a) * 0.026 + 0.006);
        c.rotation.set(Math.PI / 2, 0, -a);
        hand.add(c);
      }
      hand.rotation.set(0.1, 0, sd * -1.05); // palms face out, sideways, like oars
      arm.add(hand);
      this.root.add(arm);
      this.hands.push(arm);
      const foot = new Group(); foot.position.set(sd * 0.042, 0.012, -0.13);
      const fp = new Mesh(new SphereGeometry(0.014, 10, 8), skin); fp.scale.set(0.8, 0.35, 1.5); fp.position.z = 0.008; foot.add(fp);
      for (let k = 0; k < 5; k++) { const c = new Mesh(new ConeGeometry(0.002, 0.008, 4), claw); c.position.set((k - 2) * 0.004, 0, 0.03); c.rotation.x = Math.PI / 2; foot.add(c); }
      this.root.add(foot);
      this.feet.push(foot);
    }
    // stubby tail, carried up
    this.tail = new Mesh(new CapsuleGeometry(0.005, 0.022, 4, 6), fur); // hairy, the same velvet as the body
    this.tail.position.set(0, 0.07, -0.2); this.tail.rotation.x = -0.5;
    this.root.add(this.tail);
    this.root.traverse((o: any) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.body.add(this.gear);
  }

  /**
   * Visible kit: lamp 1 = a brass miner's helmet with a lit lamp; pack 1 = a canvas
   * backpack strapped over the shoulders, pack 2 = bigger, with a rolled bedroll on top.
   */
  setGear(lamp: number, pack: number) {
    this.gear.traverse((o: any) => { if (o.isMesh) { o.geometry.dispose(); if (o.material !== this.furMat && o.material !== this.skinMat) o.material.dispose(); } });
    this.gear.clear();
    if (lamp > 0) {
      const brass = new MeshStandardNodeMaterial({ color: 0xb08a3e, roughness: 0.38, metalness: 1 });
      const helm = new Mesh(new SphereGeometry(0.034, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), brass);
      helm.position.set(0, 0.088, 0.075); helm.scale.set(1, 0.72, 1.1); helm.rotation.x = 0.15;
      const brim = new Mesh(new CylinderGeometry(0.04, 0.04, 0.003, 24), brass);
      brim.position.set(0, 0.088, 0.077); brim.rotation.x = 0.15; brim.scale.z = 1.12;
      const lampBody = new Mesh(new CylinderGeometry(0.009, 0.011, 0.014, 14), brass);
      lampBody.rotation.x = Math.PI / 2 + 0.15; lampBody.position.set(0, 0.106, 0.108);
      const lens = new MeshStandardNodeMaterial({ color: 0x000000, roughness: 0.1 });
      lens.emissiveNode = vec3(1, 0.86, 0.6).mul(6);
      const glass = new Mesh(new CircleGeometry(0.0085, 16), lens);
      glass.position.set(0, 0.105, 0.1155); glass.rotation.x = 0.15;
      this.gear.add(helm, brim, lampBody, glass);
    }
    if (pack > 0) {
      const canvas = new MeshStandardNodeMaterial({ roughness: 0.95 });
      canvas.colorNode = mix(color(0x3a3122), color(0x4a3f2a), mx_noise_float(positionLocal.mul(400)).mul(0.5).add(0.5));
      const leather = new MeshStandardNodeMaterial({ color: 0x3b2516, roughness: 0.6 });
      const s = pack > 1 ? 0.95 : 0.78;
      const bag = new Mesh(new CapsuleGeometry(0.03 * s, 0.03 * s, 4, 12), canvas);
      bag.rotation.x = Math.PI / 2; bag.scale.set(1.25, 1, 0.75);
      bag.position.set(0, 0.125 + 0.012 * s, -0.035);
      const flap = new Mesh(new BoxGeometry(0.05 * s, 0.004, 0.04 * s), canvas); flap.position.set(0, 0.125 + 0.035 * s, -0.01); flap.rotation.x = -0.25;
      const buckle = new Mesh(new BoxGeometry(0.008, 0.003, 0.006), new MeshStandardNodeMaterial({ color: 0xb08a3e, roughness: 0.4, metalness: 1 }));
      buckle.position.set(0, 0.123 + 0.034 * s, 0.008); buckle.rotation.x = -0.6;
      this.gear.add(bag, flap, buckle);
      // shoulder straps: thin leather hoops round the chest
      for (const z of [0.012]) {
        const strap = new Mesh(new TorusGeometry(0.0655, 0.0022, 4, 28, Math.PI * 1.1), leather);
        strap.position.set(0, 0.07, z); strap.rotation.z = -Math.PI * 0.05; strap.scale.x = 1.04;
        this.gear.add(strap);
      }
      if (pack > 1) {
        const bed = new Mesh(new CylinderGeometry(0.016, 0.016, 0.09, 14), new MeshStandardNodeMaterial({ color: 0x5c2a24, roughness: 0.9 }));
        bed.rotation.z = Math.PI / 2; bed.position.set(0, 0.17, -0.06);
        this.gear.add(bed);
      }
    }
    this.gear.traverse((o: any) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  }

  update(dt: number) {
    this.t += dt;
    const t = this.t, d = this.dig, w = this.walk;
    // digging: big alternating breast-stroke sweeps of the spade hands
    this.hands.forEach((h, i) => {
      const sd = i ? 1 : -1, ph = t * 11 + i * Math.PI;
      h.rotation.y = sd * (Math.sin(ph) * 0.7 * d + Math.sin(t * 9 + i * Math.PI) * 0.25 * w * (1 - d));
      h.rotation.x = Math.cos(ph) * 0.4 * d;
    });
    this.feet.forEach((f, i) => { f.rotation.x = Math.sin(t * 9 + i * Math.PI) * 0.6 * Math.max(w, d * 0.5); });
    this.snout.rotation.y = Math.sin(t * 1.7) * 0.25 * (1 - d) + Math.sin(t * 13) * 0.05;
    this.snout.rotation.x = Math.sin(t * 2.3) * 0.12;
    this.body.position.y = Math.abs(Math.sin(t * 9)) * 0.006 * w + Math.sin(t * 11) * 0.004 * d;
    this.body.rotation.z = Math.sin(t * 5.5) * 0.06 * d;
    this.tail.rotation.z = Math.sin(t * 6) * 0.3 * (w + d * 0.5);
  }

  dispose() {
    const mats = new Set<any>();
    this.root.traverse((o: any) => { if (o.isMesh) { o.geometry.dispose(); mats.add(o.material); } });
    for (const m of mats) m.dispose();
  }
}
