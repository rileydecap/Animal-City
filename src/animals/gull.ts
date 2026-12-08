// @ts-nocheck -- TSL node typings are stricter than the runtime here
// Herring gull (Captain Gristle and his crew). Procedural: white head and body,
// silver-grey mantle, black wingtips with white "mirrors", yellow bill with the
// red gonys spot, pale eye, pink legs. Origin at the centre of mass, facing +z.
import { Group, Mesh, SphereGeometry, ConeGeometry, CylinderGeometry, PlaneGeometry, MeshStandardNodeMaterial, DoubleSide, FrontSide, BackSide, Vector3, MathUtils, Float32BufferAttribute } from 'three/webgpu';
import { positionLocal, normalLocal, mix, vec3, smoothstep, uv, float, mx_noise_float, color, attribute } from 'three/tsl';

export class Gull {
  readonly root = new Group();
  private wings: { arm: Group; hand: Group; side: number }[] = [];
  private folded: Mesh[] = [];
  private legs: Group[] = [];
  private head = new Group();
  private tail: Mesh;
  private phase = Math.random() * 6;
  /** 0 = perched, 1 = flying */
  private flyAmt = 0;

  constructor(scale = 1) {
    const feather = (top: number, under: number) => {
      const m = new MeshStandardNodeMaterial({ roughness: 0.75 });
      const n = mx_noise_float(positionLocal.mul(90)).mul(0.04);
      const mantle = smoothstep(-0.15, 0.35, normalLocal.y.add(n.mul(3)));
      m.colorNode = mix(color(under), color(top), mantle.mul(smoothstep(-0.05, 0.02, positionLocal.y))).add(n);
      return m;
    };
    const white = new MeshStandardNodeMaterial({ roughness: 0.7 });
    white.colorNode = vec3(0.93, 0.93, 0.91).add(mx_noise_float(positionLocal.mul(120)).mul(0.03));
    // body: an elongated teardrop, grey on the back
    const bg = new SphereGeometry(0.1, 32, 20);
    const p = bg.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i);
      const taper = z < 0 ? 1 + z * 2.2 : 1; // thinner towards the tail
      p.setXYZ(i, p.getX(i) * 0.95 * taper, p.getY(i) * 0.9 * taper, z * 2.3);
    }
    bg.computeVertexNormals();
    const body = new Mesh(bg, feather(0x7f8a94, 0xeeeeea));
    this.root.add(body);
    // head and neck
    const neck = new Mesh(new SphereGeometry(0.06, 20, 14), white);
    neck.scale.set(1, 1.1, 1.3);
    neck.position.set(0, 0.05, 0.19);
    this.root.add(neck);
    const hg = new SphereGeometry(0.058, 28, 18);
    const hp = hg.attributes.position;
    for (let i = 0; i < hp.count; i++) { const y = hp.getY(i), z = hp.getZ(i); hp.setXYZ(i, hp.getX(i) * 0.86, y * (y > 0 ? 0.85 : 1), z * 1.18 + (y > 0 ? -y * 0.15 : 0)); }
    hg.computeVertexNormals();
    const head = new Mesh(hg, white);
    this.head.add(head);
    this.head.position.set(0, 0.1, 0.26);
    this.root.add(this.head);
    // bill: deep yellow, red spot near the tip of the lower mandible, slight hook
    const billM = new MeshStandardNodeMaterial({ roughness: 0.35 });
    const tipZ = positionLocal.y; // cone axis is y before rotation
    billM.colorNode = mix(vec3(0.98, 0.72, 0.08), vec3(0.85, 0.12, 0.05), smoothstep(0.022, 0.03, tipZ).mul(smoothstep(0.042, 0.035, tipZ)).mul(smoothstep(0.0, -0.004, positionLocal.z)));
    const bill = new Mesh(new CylinderGeometry(0.006, 0.018, 0.085, 12, 4), billM);
    bill.scale.set(0.75, 1, 1.5);
    bill.rotation.x = Math.PI / 2;
    bill.position.set(0, -0.01, 0.095);
    this.head.add(bill);
    const hook = new Mesh(new SphereGeometry(0.009, 10, 8), billM);
    hook.position.set(0, -0.012, 0.136);
    hook.scale.set(0.7, 1.2, 1);
    this.head.add(hook);
    // pale eye with a red orbital ring and a small dark pupil: the gull glare
    for (const s of [-1, 1]) {
      const ring = new Mesh(new SphereGeometry(0.0115, 12, 10), new MeshStandardNodeMaterial({ color: 0xc8402a, roughness: 0.4 }));
      ring.position.set(s * 0.042, 0.016, 0.03);
      this.head.add(ring);
      const iris = new Mesh(new SphereGeometry(0.0095, 14, 10), new MeshStandardNodeMaterial({ color: 0xf0e7a6, roughness: 0.1 }));
      iris.position.set(s * 0.046, 0.016, 0.031);
      this.head.add(iris);
      const pupil = new Mesh(new SphereGeometry(0.004, 10, 8), new MeshStandardNodeMaterial({ color: 0x050505, roughness: 0.05 }));
      pupil.position.set(s * 0.0545, 0.017, 0.033);
      this.head.add(pupil);
      // a low "brow" so he always looks cross
      const brow = new Mesh(new SphereGeometry(0.014, 10, 6), white);
      brow.scale.set(1.3, 0.4, 1);
      brow.position.set(s * 0.04, 0.03, 0.035);
      brow.rotation.z = s * 0.4;
      this.head.add(brow);
    }
    // Captain Gristle's battered cap: navy crown, cracked black peak, tarnished badge, worn at a tilt
    const capM = new MeshStandardNodeMaterial({ roughness: 0.85 });
    capM.colorNode = vec3(0.025, 0.035, 0.07).add(mx_noise_float(positionLocal.mul(150)).mul(0.012));
    const crown = new Mesh(new CylinderGeometry(0.052, 0.046, 0.032, 20), capM);
    crown.position.set(0, 0.05, -0.004);
    const top = new Mesh(new CylinderGeometry(0.058, 0.053, 0.012, 20), capM);
    top.position.set(0, 0.07, -0.006);
    const peak = new Mesh(new CylinderGeometry(0.04, 0.04, 0.005, 16, 1, false, -Math.PI / 2, Math.PI), new MeshStandardNodeMaterial({ color: 0x080808, roughness: 0.25 }));
    peak.position.set(0, 0.038, 0.035);
    peak.rotation.x = 0.25;
    const badge = new Mesh(new SphereGeometry(0.008, 10, 8), new MeshStandardNodeMaterial({ color: 0x9c7c34, roughness: 0.4, metalness: 1 }));
    badge.scale.set(1, 1, 0.4);
    badge.position.set(0, 0.052, 0.046);
    const cap = new Group();
    cap.add(crown, top, peak, badge);
    cap.rotation.set(-0.12, 0, 0.18);
    this.head.add(cap);
    // an old scar through the right brow
    const scar = new Mesh(new CylinderGeometry(0.0016, 0.0016, 0.03, 4), new MeshStandardNodeMaterial({ color: 0x8a6a62, roughness: 0.6 }));
    scar.position.set(0.05, 0.026, 0.028);
    scar.rotation.set(0, 0, 0.5);
    this.head.add(scar);
    // tail: short white fan
    const tm = new MeshStandardNodeMaterial({ roughness: 0.75, side: DoubleSide });
    tm.colorNode = vec3(0.93, 0.93, 0.91);
    this.tail = new Mesh(new ConeGeometry(0.07, 0.16, 12, 1, true), tm);
    this.tail.scale.set(1, 1, 0.15);
    this.tail.rotation.x = -Math.PI / 2;
    this.tail.position.set(0, 0.01, -0.27);
    this.root.add(this.tail);
    // wings: inner arm and outer hand, each a feathered blade with black tips and white mirrors
    // two materials on the same blade: grey mantle with black tips on top, white below.
    // Colours are baked per vertex (u: root -> tip, v: trailing -> leading edge).
    const grain = mx_noise_float(positionLocal.mul(70)).mul(0.03);
    const topM = new MeshStandardNodeMaterial({ roughness: 0.72, side: BackSide });
    topM.colorNode = attribute('topCol', 'vec3').add(grain);
    const underM = new MeshStandardNodeMaterial({ roughness: 0.72, side: FrontSide });
    underM.colorNode = attribute('underCol', 'vec3').add(grain);
    const wingMat = [topM, underM];
    const ss = (a: number, b: number, x: number) => { const t = MathUtils.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    const lerp3 = (a: number[], b: number[], t: number) => a.map((x, i) => x + (b[i] - x) * t);
    const blade = (len: number, chord0: number, chord1: number, u0: number, u1: number) => {
      const g = new PlaneGeometry(len, 1, 10, 4);
      const pp = g.attributes.position, uu = g.attributes.uv;
      const top: number[] = [], und: number[] = [];
      for (let i = 0; i < pp.count; i++) {
        const x = pp.getX(i) + len / 2; // 0..len
        const t = x / len;
        const y = pp.getY(i) + 0.5; // 0..1 trailing -> leading
        const ch = MathUtils.lerp(chord0, chord1, t);
        // leading edge straight, trailing edge with a slight feather scallop
        const sc = Math.sin(t * 40) * 0.004 * (1 - y);
        pp.setXYZ(i, x, Math.sin(y * Math.PI) * 0.008, (y - 0.85) * ch + sc);
        const U = MathUtils.lerp(u0, u1, t);
        uu.setXY(i, U, y);
        const black = ss(0.62, 0.72, U), mirror = ss(0.88, 0.9, U) * (1 - ss(0.35, 0.5, y)), trail = 1 - ss(0.05, 0.14, y);
        let tc = lerp3([0.2, 0.235, 0.27], [0.8, 0.8, 0.77], trail); // linear values
        tc = lerp3(tc, [0.004, 0.004, 0.005], black);
        tc = lerp3(tc, [0.85, 0.85, 0.83], mirror);
        const uc = lerp3([0.75, 0.75, 0.72], [0.02, 0.02, 0.022], black * 0.8);
        top.push(...tc); und.push(...uc);
      }
      g.setAttribute('topCol', new Float32BufferAttribute(top, 3));
      g.setAttribute('underCol', new Float32BufferAttribute(und, 3));
      g.computeVertexNormals();
      return g;
    };
    for (const side of [-1, 1]) {
      const arm = new Group(), hand = new Group();
      const ag = blade(0.3, 0.17, 0.15, 0, 0.45), hg2 = blade(0.38, 0.15, 0.05, 0.45, 1);
      for (const m of wingMat) {
        const am = new Mesh(ag, m); am.scale.x = side; arm.add(am);
        const hm = new Mesh(hg2, m); hm.scale.x = side; hand.add(hm);
      }
      hand.position.x = side * 0.3;
      arm.add(hand);
      arm.position.set(side * 0.06, 0.04, 0.06);
      this.root.add(arm);
      this.wings.push({ arm, hand, side });
      // folded wing for perching: long grey tapering shape, black primaries past the tail
      const fg = new SphereGeometry(0.05, 18, 10);
      const fp = fg.attributes.position;
      for (let i = 0; i < fp.count; i++) { const z = fp.getZ(i), t = z < 0 ? -z / 0.05 : 0; fp.setXYZ(i, fp.getX(i) * 0.55 * (1 - t * 0.6), fp.getY(i) * 0.5 * (1 - t * 0.5), z * 4.6); }
      fg.computeVertexNormals();
      const fm = new MeshStandardNodeMaterial({ roughness: 0.72 });
      fm.colorNode = mix(vec3(0.2, 0.235, 0.27), vec3(0.004, 0.004, 0.005), smoothstep(-0.1, -0.15, positionLocal.z)).add(mx_noise_float(positionLocal.mul(70)).mul(0.03));
      const f = new Mesh(fg, fm);
      f.position.set(side * 0.07, 0.045, -0.07);
      f.rotation.set(-0.1, side * 0.08, 0);
      this.root.add(f);
      this.folded.push(f);
      // legs: pink, webbed feet
      const leg = new Group();
      const lm = new MeshStandardNodeMaterial({ color: 0xd99a8c, roughness: 0.55 });
      const shin = new Mesh(new CylinderGeometry(0.007, 0.008, 0.1, 6), lm);
      shin.position.y = -0.05;
      leg.add(shin);
      const foot = new Mesh(new ConeGeometry(0.03, 0.06, 3), lm);
      foot.scale.set(1, 1, 0.15);
      foot.rotation.set(Math.PI / 2, 0, 0);
      foot.position.set(0, -0.1, 0.02);
      leg.add(foot);
      leg.position.set(side * 0.04, -0.06, -0.01);
      this.root.add(leg);
      this.legs.push(leg);
    }
    this.root.scale.setScalar(scale * 1.25); // a little larger than life, like the passengers
    this.root.traverse((o: any) => { if (o.isMesh) { o.castShadow = true; } });
  }

  /** Flying: flap 0..1 (0 = glide), bank in radians. */
  fly(dt: number, flap: number, bank = 0) {
    this.flyAmt = MathUtils.damp(this.flyAmt, 1, 6, dt);
    this.pose(dt, flap, bank);
  }

  perch(dt: number, look = 0) {
    this.flyAmt = MathUtils.damp(this.flyAmt, 0, 8, dt);
    this.pose(dt, 0, 0);
    this.head.rotation.y = MathUtils.damp(this.head.rotation.y, look, 5, dt);
  }

  private pose(dt: number, flap: number, bank: number) {
    const k = this.flyAmt;
    this.phase += dt * (5.5 + flap * 2.5);
    const s = Math.sin(this.phase);
    for (const w of this.wings) {
      w.arm.visible = k > 0.4;
      const beat = s * 0.55 * flap + (1 - flap) * 0.06;
      w.arm.rotation.z = w.side * (beat + 0.08 + bank * 0.2 * w.side);
      w.arm.rotation.y = -w.side * 0.05;
      w.hand.rotation.z = w.side * (Math.sin(this.phase - 0.6) * 0.45 * flap - 0.05);
      w.hand.rotation.y = -w.side * (0.25 - flap * 0.1); // swept-back hand, gull wing
    }
    for (const f of this.folded) f.visible = k <= 0.4;
    for (const l of this.legs) { l.rotation.x = k * 1.3; l.position.y = -0.06 + k * 0.02; }
    this.tail.scale.x = 1 + k * 0.6;
    this.root.rotation.z = -bank * k;
    if (k < 0.5) this.head.position.y = 0.1 + Math.sin(this.phase * 0.3) * 0.004;
  }

  /** Where the body sits above its feet when perched (in world units). */
  get standHeight() { return 0.16 * this.root.scale.y; }

  lookAt(v: Vector3) { void v; }
}
