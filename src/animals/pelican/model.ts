// @ts-nocheck
// Procedural brown pelican. Real proportions (about 1.2 m long, 2 m wingspan),
// body plumage as shell layers, wings and tail as individual feather cards on a
// simple wing rig, a stretchable throat pouch, glossy eyes and webbed feet.
import {
  Group, Mesh, InstancedMesh, BufferGeometry, Float32BufferAttribute, InstancedBufferAttribute, PlaneGeometry,
  SphereGeometry, CylinderGeometry, MeshStandardNodeMaterial, MeshPhysicalNodeMaterial, Vector3, Matrix4, Quaternion,
  CatmullRomCurve3, DoubleSide, Object3D, Color, MathUtils, ConeGeometry,
} from 'three/webgpu';
import {
  Fn, attribute, uniform, float, vec2, vec3, vec4, mix, smoothstep, positionLocal, normalLocal, instanceIndex,
  floor, fract, abs, length, time, sin, cos, texture, uv, clamp, pow, max, color, step, mx_noise_float, frontFacing,
  normalView, dot, positionWorld, select,
} from 'three/tsl';
import { h11 } from '../../render/tslutil';
import { makeFeatherAtlas, ATLAS_COLS } from './featherAtlas';
import { uWetness, uWind } from '../../render/uniforms';
import type { Preset } from '../../core/quality';

const C = (h: number) => new Color(h); // sRGB hex -> linear Color

// Plumage palette (adult brown pelican, early breeding).
const PAL = {
  crown: C(0xe9dca2), head: C(0xf1ece0), foreneck: C(0xeae4d6), hindneck: C(0x3e2417),
  back: C(0x5e5042), backEdge: C(0x84796a), belly: C(0x3a322a), tail: C(0x3a332c),
  primary: C(0x1f1c1a), secondary: C(0x2f2a26), covert: C(0x5c544a), covertEdge: C(0x7d7466), under: C(0x6d675f),
  bill: C(0x8a8278), billTip: C(0x9c6a52), pouch: C(0x2c2b26), skin: C(0x6f5a55), feet: C(0x2a2927),
};

// ---------------------------------------------------------------- loft helper

type Profile = (s: number) => { w: number; h: number; dy?: number };

/** Loft elliptical cross-sections along a spine curve. Adds attribute `sp` = (s along, angle 0..1). */
function loft(curve: CatmullRomCurve3, prof: Profile, rings: number, seg: number, capEnds = true): BufferGeometry {
  const pos: number[] = [], nrm: number[] = [], sp: number[] = [], uvs: number[] = [], idx: number[] = [];
  const frames = curve.computeFrenetFrames(rings, false);
  const up = new Vector3(0, 1, 0);
  for (let i = 0; i <= rings; i++) {
    const s = i / rings;
    const P = curve.getPointAt(s);
    const T = curve.getTangentAt(s).normalize();
    // stable frame: side = T x up, vertical = side x T
    // The spine lies in the YZ plane, so a fixed side axis avoids twisting where the neck turns vertical.
    const side = new Vector3(-1, 0, 0);
    const vert = new Vector3().crossVectors(side, T).normalize();
    const { w, h, dy = 0 } = prof(s);
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      const cx = Math.cos(a), sy = Math.sin(a);
      const p = P.clone().addScaledVector(side, cx * w).addScaledVector(vert, sy * h + dy);
      const n = side.clone().multiplyScalar(cx / Math.max(w, 1e-4)).addScaledVector(vert, sy / Math.max(h, 1e-4)).normalize();
      pos.push(p.x, p.y, p.z); nrm.push(n.x, n.y, n.z);
      sp.push(s, j / seg); uvs.push(j / seg, s);
    }
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) {
    const a = i * (seg + 1) + j, b = a + seg + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nrm, 3));
  g.setAttribute('sp', new Float32BufferAttribute(sp, 2));
  g.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  return g;
}

// ---------------------------------------------------------------- wing rig data

interface FeatherDef {
  wing: number;     // +1 right, -1 left, 0 tail
  kind: number;     // atlas column
  seg: 0 | 1 | 2;   // 0 humerus, 1 forearm, 2 hand (wings); tail uses 0
  t: number;        // 0..1 along the segment
  fan: number;      // spread angle (radians) toward the wing tip
  len: number; width: number;
  layer: number;    // stacking order (higher = on top)
  tint: Color; tintEdge: Color;
  bend: number;
  fold: number;     // order in folded stack
  fs: number; ft: number; tilt: number; // folded placement on the body: spine s, angle up the side, tilt toward the back
}

export interface PelicanPose {
  fold: number;      // 0 spread, 1 folded
  flap: number;      // -1..1 wing stroke position
  pouch: number;     // 0..1 stretch
  headYaw: number; headPitch: number;
  breathe: number;
}

export class Pelican {
  readonly root = new Group();
  readonly pose: PelicanPose = { fold: 1, flap: 0, pouch: 0, headYaw: 0, headPitch: 0, breathe: 0 };
  readonly uPouch = uniform(0);
  /** Plumage variant: body tint and how juvenile (brown-necked) the bird looks. */
  readonly uBody = uniform(new Color(1, 1, 1));
  readonly uYoung = uniform(0);
  private accessories = new Group();
  private band: Mesh | null = null;
  private head = new Group();
  readonly legs: Group[] = [];
  /** Pouch fullness from a passenger or fish (0..1); keeps the pouch bulged. */
  carry = 0;
  private feathers: FeatherDef[] = [];
  private featherMesh!: InstancedMesh;
  private leadingEdge: Mesh[] = [];
  private shoulder = { r: new Vector3(0.1, 0.17, 0.12), l: new Vector3(-0.1, 0.17, 0.12) };
  private tmpM = new Matrix4();
  private foldCache: Array<{ pos: Vector3; dir: Vector3; up: Vector3 }> = [];
  private t = 0;
  private nextLook = 0;
  private lookTarget = { yaw: 0, pitch: 0 };
  private gape = 0;
  private nextGape = 6;

  constructor(private preset: Preset) {
    this.buildBody();
    this.buildHead();
    this.buildFeathers();
    this.buildLegs();
    this.root.traverse((o) => { if ((o as Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  }

  // ---------------------------------------------------------------- plumage colour (TSL)
  /** Body colour from loft coords: s = tail(0) -> top of neck(1), a = angle (0.25 = back, 0.75 = belly). */
  private plumageColor(s: any, a: any) {
    const top = cos(a.sub(0.25).mul(Math.PI * 2)).mul(0.5).add(0.5); // 1 on the back, 0 on the belly
    const neck = smoothstep(0.64, 0.74, s);
    const body = mix(color(PAL.belly), color(PAL.back), smoothstep(0.3, 0.8, top)).mul(this.uBody);
    // neck: white front, chestnut stripe down the back of the neck (breeding plumage)
    const hind = smoothstep(0.55, 0.8, top).mul(smoothstep(0.68, 0.78, s));
    const neckCol = mix(mix(color(PAL.foreneck), color(PAL.hindneck), hind), color(0x7a6e60), this.uYoung);
    let col = mix(body, neckCol, neck);
    col = mix(col, color(PAL.tail), smoothstep(0.1, 0.0, s));
    return col;
  }
  /** Head colour: white face, pale yellow crown. */
  private headColor(s: any, a: any) {
    const top = cos(a.sub(0.25).mul(Math.PI * 2)).mul(0.5).add(0.5);
    return mix(mix(color(PAL.head), color(PAL.crown), smoothstep(0.6, 0.9, top).mul(smoothstep(0.1, 0.4, s))), color(0x8a7c6a), this.uYoung);
  }

  private spine!: CatmullRomCurve3;
  private prof!: Profile;

  /** Head turn: vertices near the top of the neck rotate with the head (simple skinning in the shader). */
  readonly uHeadYaw = uniform(0);
  readonly uHeadPitch = uniform(0);
  private headPivot = new Vector3(0, 0.47, 0.16);
  private rotateHead(p: any, w: any) {
    const piv = vec3(this.headPivot.x, this.headPivot.y, this.headPivot.z);
    const q = p.sub(piv);
    const yaw = this.uHeadYaw.mul(w), pitch = this.uHeadPitch.mul(w);
    // pitch about X then yaw about Y
    const y1 = q.y.mul(cos(pitch)).sub(q.z.mul(sin(pitch)));
    const z1 = q.y.mul(sin(pitch)).add(q.z.mul(cos(pitch)));
    const x2 = q.x.mul(cos(yaw)).add(z1.mul(sin(yaw)));
    const z2 = q.x.mul(sin(yaw)).negate().add(z1.mul(cos(yaw)));
    return vec3(x2, y1, z2).add(piv);
  }

  /** Base skin + instanced shell layers for a lofted plumage surface. */
  private featherCoat(g: BufferGeometry, colorFn: (s: any, a: any) => any, opts: { thick: number; rows: number; cols: number; headW: (s: any) => any }) {
    const sp = attribute('sp', 'vec2');
    const headW = opts.headW(sp.x);
    const base = new MeshPhysicalNodeMaterial({ roughness: 0.85, sheen: 0.6, sheenRoughness: 0.5 });
    base.positionNode = this.rotateHead(positionLocal, headW);
    base.colorNode = colorFn(sp.x, sp.y).mul(0.55).mul(mix(float(1), float(0.55), uWetness));
    base.sheenColorNode = vec3(0.3, 0.29, 0.27);
    const baseMesh = new Mesh(g, base);
    this.root.add(baseMesh);
    const dbg = new URLSearchParams(location.search).get('pdbg');
    if (dbg === 'shells') baseMesh.visible = false;

    const N = this.preset.featherShells;
    const shell = new MeshStandardNodeMaterial({ roughness: 0.8, alphaTest: 0.5, side: DoubleSide });
    const L = float(instanceIndex).add(1).div(N);
    const thick = float(opts.thick).mul(smoothstep(0.0, 0.06, sp.x));
    const wetClump = mix(float(1), float(0.5), uWetness);
    shell.positionNode = Fn(() => {
      const wind = mx_noise_float(positionLocal.mul(9).add(time.mul(vec3(1.3, 0.4, 0.9)))).mul(0.002).mul(L.mul(L));
      const p = positionLocal.add(normalLocal.mul(L.mul(thick).mul(wetClump))).add(vec3(0, -0.003, -0.004).mul(L.mul(L))).add(uWind.mul(wind));
      return this.rotateHead(p, headW);
    })();
    shell.colorNode = Fn(() => {
      // Overlapping contour feathers in staggered rows, tips pointing toward the tail.
      const rows = float(opts.rows), cols = float(opts.cols);
      const row = floor(sp.x.mul(rows));
      const cu = sp.y.mul(cols).add(row.mul(0.5));
      const cell = vec2(fract(cu).sub(0.5), fract(sp.x.mul(rows)));
      const id = h11(floor(cu).add(row.mul(97.13)));
      const shape = float(1).sub(length(vec2(cell.x.mul(1.6), cell.y.sub(0.45).mul(1.25))));
      // barbs: fine strands radiating from the feather's centre line; only fray the very edge
      const barb = h11(floor(vec2(cell.x.mul(40).add(cell.y.mul(10).mul(cell.x.sign())), cell.y.mul(3)).add(id.mul(31))).dot(vec2(1, 57)));
      const a = clamp(shape.mul(2.2).add(0.35), 0, 1).sub(barb.mul(0.25).mul(smoothstep(0.35, 0.0, shape)));
      const pc = colorFn(sp.x, sp.y);
      const top = cos(sp.y.sub(0.25).mul(Math.PI * 2)).mul(0.5).add(0.5);
      const fringe = smoothstep(0.05, 0.3, shape).oneMinus().mul(smoothstep(0.5, 0.85, top)).mul(smoothstep(0.64, 0.4, sp.x));
      let c = mix(pc, color(PAL.backEdge), fringe.mul(0.75));
      c = c.mul(id.mul(0.16).add(0.9)).mul(smoothstep(-0.05, 0.25, shape).mul(0.25).add(0.75));
      c = c.mul(mix(float(0.45), float(1.0), L));
      c = c.mul(mix(float(1), float(0.55), uWetness));
      return vec4(c, step(L, a));
    })();
    shell.opacityNode = shell.colorNode.a;
    shell.roughnessNode = mix(float(0.85), float(0.4), uWetness);
    const shells = new InstancedMesh(g, shell, N);
    const I = new Matrix4();
    for (let i = 0; i < N; i++) shells.setMatrixAt(i, I);
    shells.frustumCulled = false;
    if (dbg === 'base') shells.visible = false;
    if (dbg === 'red') { shell.colorNode = vec4(0.2, 0, 0, 1); shell.opacityNode = float(1); }
    this.root.add(shells);
  }

  private buildBody() {
    // Resting brown pelican, side profile: long low body, deep chest, neck in an S on the shoulders.
    this.spine = new CatmullRomCurve3([
      new Vector3(0, 0.12, -0.5), new Vector3(0, 0.125, -0.38), new Vector3(0, 0.115, -0.18), new Vector3(0, 0.105, 0.02),
      new Vector3(0, 0.13, 0.17), new Vector3(0, 0.21, 0.245), new Vector3(0, 0.33, 0.25), new Vector3(0, 0.43, 0.205),
      new Vector3(0, 0.475, 0.15),
    ], false, 'centripetal');
    const key: Array<[number, number, number, number]> = [
      // s, half-width, half-height, vertical offset
      [0.0, 0.02, 0.016, 0], [0.07, 0.055, 0.03, 0], [0.18, 0.105, 0.075, -0.01], [0.32, 0.142, 0.125, -0.035],
      [0.46, 0.15, 0.142, -0.04], [0.56, 0.128, 0.13, -0.025], [0.64, 0.08, 0.085, -0.005], [0.72, 0.05, 0.054, 0],
      [0.84, 0.042, 0.047, 0], [0.93, 0.044, 0.05, 0], [1.0, 0.042, 0.047, 0],
    ];
    this.prof = (s: number) => {
      let k = 0;
      while (k < key.length - 2 && key[k + 1][0] < s) k++;
      const [s0, w0, h0, d0] = key[k], [s1, w1, h1, d1] = key[k + 1];
      const t = MathUtils.smoothstep(s, s0, s1);
      return { w: MathUtils.lerp(w0, w1, t), h: MathUtils.lerp(h0, h1, t), dy: MathUtils.lerp(d0, d1, t) };
    };
    const g = loft(this.spine, this.prof, 96, 44);
    this.featherCoat(g, (a, b) => this.plumageColor(a, b), { thick: 0.012, rows: 70, cols: 40, headW: (sx) => smoothstep(0.86, 0.98, sx) });

    // Head: a short loft along the skull, tilted down so the bill rests on the neck.
    const head = new CatmullRomCurve3([
      new Vector3(0, 0.5, 0.1), new Vector3(0, 0.515, 0.145), new Vector3(0, 0.5, 0.195), new Vector3(0, 0.477, 0.232),
    ], false, 'centripetal');
    const hg = loft(head, (s) => ({
      w: (0.05 * Math.sin(Math.min(1, s * 2.2) * Math.PI * 0.5) + 0.001) * (1 - Math.pow(s, 2.5) * 0.5),
      h: (0.054 * Math.sin(Math.min(1, s * 2.4) * Math.PI * 0.5) + 0.001) * (1 - Math.pow(s, 1.8) * 0.6),
      dy: s * 0.004,
    }), 40, 36);
    this.featherCoat(hg, (a, b) => this.headColor(a, b), { thick: 0.0032, rows: 40, cols: 30, headW: () => float(1) });
  }

  /** Point on the body surface (CPU mirror of the loft), for placing folded wing feathers. */
  surface(s: number, theta: number, side: number) {
    const P = this.spine.getPointAt(s);
    const T = this.spine.getTangentAt(s).normalize();
    const sideV = new Vector3(-1, 0, 0);
    const vert = new Vector3().crossVectors(sideV, T).normalize();
    const { w, h, dy = 0 } = this.prof(s);
    const c = Math.cos(theta), sn = Math.sin(theta);
    const p = P.clone().addScaledVector(sideV, -c * w).addScaledVector(vert, sn * h + dy);
    const n = sideV.clone().multiplyScalar(-c / w).addScaledVector(vert, sn / h).normalize();
    if (side < 0) { p.x = -p.x; n.x = -n.x; }
    const back = T.clone().negate();
    back.addScaledVector(n, -back.dot(n)).normalize();
    const up = vert.clone(); if (side < 0) up.x = -up.x;
    up.addScaledVector(n, -up.dot(n)).normalize();
    return { p, n, back, up };
  }

  private buildHead() {
    const H = this.head;
    H.position.copy(this.headPivot);
    this.root.add(H);
    // eyes: pale iris, black pupil, wet clearcoat, bare skin ring
    const eyeM = new MeshPhysicalNodeMaterial({ roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.02 });
    eyeM.colorNode = Fn(() => {
      const d = length(uv().sub(vec2(0.25, 0.5)).mul(vec2(4, 2)));
      const pupil = smoothstep(0.16, 0.2, d);
      const ring = smoothstep(0.45, 0.5, d);
      return mix(vec3(0.015), mix(vec3(0.8, 0.86, 0.88), color(PAL.skin), ring), pupil);
    })();
    for (const side of [-1, 1]) {
      const eye = new Mesh(new SphereGeometry(0.0085, 20, 14), eyeM);
      eye.position.set(side * 0.04, 0.035, 0.02);
      eye.rotation.y = side > 0 ? 0 : Math.PI;
      H.add(eye);
      const patch = new Mesh(new SphereGeometry(0.014, 16, 10), new MeshStandardNodeMaterial({ color: PAL.skin, roughness: 0.55 }));
      patch.scale.set(0.45, 0.8, 1.3);
      patch.position.set(side * 0.037, 0.033, 0.026);
      H.add(patch);
    }
    this.buildBill(H);
  }

  private buildBill(H: Group) {
    // Bill points forward and down, resting along the front of the neck.
    const L = 0.33;
    const dir = new Vector3(0, -0.72, 0.69).normalize();
    const base = new Vector3(0, 0.008, 0.058);
    const tip = base.clone().addScaledVector(dir, L);
    // upper mandible
    const upCurve = new CatmullRomCurve3([base, base.clone().lerp(tip, 0.5).add(new Vector3(0, 0.006, 0)), tip.clone().add(new Vector3(0, 0.004, 0))]);
    const upG = loft(upCurve, (s) => ({ w: MathUtils.lerp(0.036, 0.026, Math.pow(s, 0.6)) + 0.006 * MathUtils.smoothstep(s, 0.8, 0.95) - 0.012 * MathUtils.smoothstep(s, 0.96, 1.0), h: MathUtils.lerp(0.018, 0.008, s) + 0.004 * MathUtils.smoothstep(s, 0.9, 1.0) }), 48, 24);
    const billM = new MeshPhysicalNodeMaterial({ roughness: 0.38, clearcoat: 0.3, clearcoatRoughness: 0.3 });
    const sp = attribute('sp', 'vec2');
    billM.colorNode = Fn(() => {
      const ridge = smoothstep(0.08, 0.0, abs(sp.y.sub(0.25)));
      const c = mix(color(PAL.bill), color(PAL.billTip), smoothstep(0.55, 0.95, sp.x));
      const streak = mx_noise_float(vec2(sp.x.mul(40), sp.y.mul(6))).mul(0.08).add(1);
      return c.mul(streak).mul(ridge.mul(0.15).add(0.92));
    })();
    const upper = new Mesh(upG, billM);
    H.add(upper);
    // hooked nail at the tip
    const nail = new Mesh(new SphereGeometry(0.011, 12, 8), new MeshStandardNodeMaterial({ color: new Color(0x5a3426), roughness: 0.35 }));
    nail.scale.set(1, 0.9, 1.4);
    nail.position.copy(tip).add(new Vector3(0, -0.006, 0.004));
    H.add(nail);
    // lower mandible rami (two thin rods)
    const ramM = new MeshStandardNodeMaterial({ color: PAL.bill, roughness: 0.45 });
    for (const side of [-1, 1]) {
      const c = new CatmullRomCurve3([base.clone().add(new Vector3(side * 0.022, -0.02, -0.01)), base.clone().lerp(tip, 0.5).add(new Vector3(side * 0.018, -0.016, 0)), tip.clone().add(new Vector3(side * 0.008, -0.012, -0.012))]);
      H.add(new Mesh(loft(c, (t) => ({ w: 0.007 - t * 0.002, h: 0.008 - t * 0.002 }), 24, 10), ramM));
    }
    // throat pouch: a U-shaped membrane hanging between the rami; vertex shader stretches it with uPouch.
    const pouchCurve = new CatmullRomCurve3([
      base.clone().add(new Vector3(0, -0.03, -0.06)), base.clone().lerp(tip, 0.35).add(new Vector3(0, -0.03, 0)),
      base.clone().lerp(tip, 0.75).add(new Vector3(0, -0.02, 0)), tip.clone().add(new Vector3(0, -0.015, -0.02)),
    ]);
    const pg = loft(pouchCurve, (s) => ({ w: MathUtils.lerp(0.024, 0.01, s), h: 0.022 * Math.sin(Math.min(1, s * 1.2 + 0.15) * Math.PI) + 0.004 }), 36, 24);
    const pouchM = new MeshPhysicalNodeMaterial({ roughness: 0.45, sheen: 0.4, sheenRoughness: 0.6, side: DoubleSide });
    const pouchAmt = this.uPouch;
    pouchM.positionNode = Fn(() => {
      const below = clamp(sin(sp.y.mul(Math.PI * 2)).negate(), 0, 1); // 1 at the bottom of the section
      const bulge = sin(sp.x.mul(Math.PI)).mul(below);
      const amt = pouchAmt.max(0.15); // a relaxed pouch always sags a little
      return positionLocal.add(vec3(0, -1, 0.15).mul(bulge.mul(amt).mul(0.13))).add(normalLocal.mul(bulge.mul(amt).mul(0.02)));
    })();
    pouchM.colorNode = Fn(() => {
      const wrinkles = sin(sp.x.mul(140).add(mx_noise_float(vec2(sp.x.mul(20), sp.y.mul(8))).mul(4))).mul(0.5).add(0.5);
      return color(PAL.pouch).mul(mix(float(0.75), float(1.15), wrinkles.mul(float(1).sub(pouchAmt.mul(0.7)))));
    })();
    pouchM.sheenColorNode = vec3(0.25, 0.22, 0.2);
    H.add(new Mesh(pg, pouchM));
  }

  private buildLegs() {
    // Perched pose: short tarsi under the belly, webbed feet gripping the piling top.
    const m = new MeshStandardNodeMaterial({ color: PAL.feet, roughness: 0.6 });
    const web = new MeshStandardNodeMaterial({ color: new Color(0x34322f), roughness: 0.7, side: DoubleSide });
    for (const side of [-1, 1]) {
      const g = new Group();
      const tars = new Mesh(new CylinderGeometry(0.012, 0.014, 0.09, 8), m);
      tars.position.set(0, 0.045, 0);
      g.add(tars);
      const toes = [-0.5, -0.15, 0.2, 0.55];
      const tipPts: Vector3[] = [];
      toes.forEach((a, i) => {
        const len = i === 0 ? 0.06 : 0.085;
        const toe = new Mesh(new CylinderGeometry(0.005, 0.008, len, 6), m);
        toe.rotation.x = Math.PI / 2;
        const dir = new Vector3(Math.sin(a), 0, Math.cos(a));
        toe.position.copy(dir.clone().multiplyScalar(len / 2));
        toe.lookAt(dir.clone().multiplyScalar(len));
        toe.rotateX(Math.PI / 2);
        g.add(toe);
        tipPts.push(dir.clone().multiplyScalar(len).add(new Vector3(0, -0.006, 0)));
      });
      // webbing between all four toes (totipalmate)
      const wg = new BufferGeometry();
      const v: number[] = [];
      for (let i = 0; i < tipPts.length - 1; i++) v.push(0, 0, 0, tipPts[i].x, tipPts[i].y, tipPts[i].z, tipPts[i + 1].x, tipPts[i + 1].y, tipPts[i + 1].z);
      wg.setAttribute('position', new Float32BufferAttribute(v, 3));
      wg.computeVertexNormals();
      g.add(new Mesh(wg, web));
      g.position.set(side * 0.07, -0.068, 0.06);
      this.legs.push(g);
      this.root.add(g);
    }
  }

  // ---------------------------------------------------------------- wings and tail
  private buildFeathers() {
    const F: FeatherDef[] = [];
    for (const wing of [1, -1]) {
      // primaries P1..P10 along the hand (P10 outermost)
      for (let i = 0; i < 10; i++) {
        const t = i / 9;
        F.push({ wing, kind: 0, seg: 2, t: 0.1 + t * 0.85, fan: 0.25 + t * 1.15, len: 0.34 + t * 0.14 - (i === 9 ? 0.05 : 0), width: 0.08, layer: 1 + i * 0.05, tint: PAL.primary, tintEdge: PAL.primary, bend: -0.06, fold: 30 + i, fs: 0.5 - i * 0.008, ft: 0.95 + i * 0.025, tilt: 0.1 + i * 0.012 });
      }
      // secondaries along the forearm, tertials on the humerus
      for (let i = 0; i < 16; i++) {
        const t = i / 15;
        F.push({ wing, kind: 1, seg: 1, t: 1 - t * 0.95, fan: 0.12 - t * 0.12, len: 0.25 - t * 0.02, width: 0.085, layer: 1.6 - i * 0.02, tint: PAL.secondary, tintEdge: PAL.covert, bend: -0.03, fold: 10 + i, fs: 0.6 - i * 0.012, ft: 0.35 + i * 0.03, tilt: 0.0 });
      }
      for (let i = 0; i < 7; i++) {
        const t = i / 6;
        F.push({ wing, kind: 1, seg: 0, t: 1 - t * 0.85, fan: -0.05 - t * 0.35, len: 0.21 - t * 0.04, width: 0.085, layer: 1.9 - i * 0.02, tint: PAL.back, tintEdge: PAL.covertEdge, bend: -0.02, fold: i, fs: 0.6 - i * 0.012, ft: 1.2 + i * 0.02, tilt: 0.05 });
      }
      // greater coverts over the secondaries and primary coverts on the hand
      for (let i = 0; i < 16; i++) {
        const t = i / 15;
        F.push({ wing, kind: 2, seg: 1, t: 1 - t * 0.95, fan: 0.1 - t * 0.1, len: 0.12, width: 0.06, layer: 3, tint: PAL.covert, tintEdge: PAL.covertEdge, bend: -0.01, fold: 50 + i, fs: 0.62 - i * 0.011, ft: 0.4 + i * 0.03, tilt: 0.0 });
      }
      for (let i = 0; i < 8; i++) {
        const t = i / 7;
        F.push({ wing, kind: 2, seg: 2, t: 0.05 + t * 0.7, fan: 0.35 + t * 0.9, len: 0.13, width: 0.055, layer: 3, tint: PAL.secondary, tintEdge: PAL.covert, bend: -0.01, fold: 70 + i, fs: 0.56 - i * 0.008, ft: 0.95 + i * 0.03, tilt: 0.08 });
      }
      // median and lesser coverts: rows of short feathers covering the leading edge
      for (let row = 0; row < 3; row++) for (let i = 0; i < 18; i++) {
        const t = i / 17;
        const seg = (t < 0.4 ? 0 : 1) as 0 | 1;
        const tt = seg === 0 ? t / 0.4 : (t - 0.4) / 0.6;
        F.push({ wing, kind: 2, seg, t: tt, fan: 0.05, len: 0.08 - row * 0.015, width: 0.05, layer: 4 + row, tint: PAL.covert, tintEdge: PAL.covertEdge, bend: 0.0, fold: 90 + row * 20 + i, fs: 0.64 - row * 0.012 - t * 0.06, ft: 0.35 + t * 0.9, tilt: 0.0 });
      }
    }
    // tail: 12 rectrices
    for (let i = 0; i < 12; i++) {
      const t = i / 11;
      F.push({ wing: 0, kind: 3, seg: 0, t, fan: (t - 0.5) * 0.9, len: 0.15 - Math.abs(t - 0.5) * 0.03, width: 0.05, layer: 1 + Math.abs(t - 0.5), tint: PAL.tail, tintEdge: PAL.back, bend: -0.02, fold: 0, fs: 0, ft: 0, tilt: 0 });
    }
    this.feathers = F;

    // card geometry: width along x, length along +z from 0..1, segmented for bending
    const g = new PlaneGeometry(1, 1, 2, 8);
    g.rotateX(-Math.PI / 2); // lie in xz, normal +y
    g.translate(0, 0, 0.5);
    const n = F.length;
    const kindA = new Float32Array(n), tintA = new Float32Array(n * 3), edgeA = new Float32Array(n * 3), bendA = new Float32Array(n);
    F.forEach((f, i) => {
      kindA[i] = f.kind; bendA[i] = f.bend;
      tintA.set([f.tint.r, f.tint.g, f.tint.b], i * 3);
      edgeA.set([f.tintEdge.r, f.tintEdge.g, f.tintEdge.b], i * 3);
    });
    g.setAttribute('fKind', new InstancedBufferAttribute(kindA, 1));
    g.setAttribute('fTint', new InstancedBufferAttribute(tintA, 3));
    g.setAttribute('fEdge', new InstancedBufferAttribute(edgeA, 3));
    g.setAttribute('fBend', new InstancedBufferAttribute(bendA, 1));

    const atlas = makeFeatherAtlas();
    const m = new MeshStandardNodeMaterial({ side: DoubleSide, alphaTest: 0.45, roughness: 0.7 });
    const kind = attribute('fKind', 'float');
    const tint = attribute('fTint', 'vec3');
    const edge = attribute('fEdge', 'vec3');
    const bend = attribute('fBend', 'float');
    m.positionNode = Fn(() => {
      const z = positionLocal.z; // 0 base .. 1 tip (before instance scale)
      const camber = float(1).sub(positionLocal.x.mul(2).pow(2)).mul(0.04);
      const flutter = sin(time.mul(17).add(float(instanceIndex).mul(1.7))).mul(0.015).mul(z.mul(z)).mul(length(uWind).mul(0.6).add(0.3));
      return positionLocal.add(vec3(0, bend.mul(z.mul(z)).mul(6).add(camber.mul(z)).add(flutter), 0));
    })();
    const auv = vec2(uv().x.add(kind).div(ATLAS_COLS), float(1).sub(uv().y)); // card z runs base->tip
    const tex = texture(atlas, auv);
    m.colorNode = Fn(() => {
      const lum = tex.r;
      // edges of the vane pick up the paler edge tint; underside is lighter grey
      const edgeAmt = smoothstep(0.35, 0.5, abs(uv().x.sub(0.5)));
      const top = mix(tint, edge, edgeAmt.mul(0.8));
      const c = select(frontFacing, top, mix(top, color(PAL.under), 0.55));
      return c.mul(this.uBody).mul(lum.mul(0.75).add(0.55)).mul(mix(float(1), float(0.6), uWetness));
    })();
    m.opacityNode = tex.a;
    m.roughnessNode = mix(float(0.7), float(0.35), uWetness);
    this.featherMesh = new InstancedMesh(g, m, n);
    this.featherMesh.frustumCulled = false;
    this.featherMesh.castShadow = true;
    this.root.add(this.featherMesh);

    // leading edge of each wing (the skin and bone the coverts sit on)
    const edgeM = new MeshPhysicalNodeMaterial({ roughness: 0.8, sheen: 0.5 });
    edgeM.colorNode = color(PAL.covert).mul(0.8);
    for (let i = 0; i < 2; i++) {
      const geo = new CylinderGeometry(1, 1, 1, 10, 24, true);
      const mesh = new Mesh(geo, edgeM);
      mesh.frustumCulled = false;
      this.leadingEdge.push(mesh);
      this.root.add(mesh);
    }
  }

  // ---------------------------------------------------------------- rig
  private chain(wing: number, fold: number, flap: number) {
    // Joint directions in body space (right wing; mirrored for left).
    const lerpDir = (a: Vector3, b: Vector3, t: number) => a.clone().lerp(b, t).normalize();
    const hum = lerpDir(new Vector3(1, 0.05, -0.15), new Vector3(0.25, -0.05, -1), fold);
    const fore = lerpDir(new Vector3(1, 0.02, 0.12), new Vector3(0.12, 0.05, 1), fold);
    const hand = lerpDir(new Vector3(1, -0.02, -0.25), new Vector3(0.08, 0.05, -1), fold);
    const Lh = MathUtils.lerp(0.22, 0.16, fold), Lf = MathUtils.lerp(0.3, 0.24, fold), Lw = 0.22;
    // flap: roll the whole wing about the body's long axis; wrist flexes on the upstroke
    const roll = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), flap * 0.85 * (1 - fold));
    const wristBend = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.max(0, flap) * 0.5 * (1 - fold));
    const S = this.shoulder.r.clone();
    const mir = (v: Vector3) => (wing < 0 ? new Vector3(-v.x, v.y, v.z) : v);
    const dirs = [hum, fore, hand.clone().applyQuaternion(wristBend)].map((d) => d.applyQuaternion(roll));
    const E = S.clone().addScaledVector(dirs[0], Lh);
    const W = E.clone().addScaledVector(dirs[1], Lf);
    const T = W.clone().addScaledVector(dirs[2], Lw);
    const up = new Vector3(0, 1, 0).applyQuaternion(roll);
    return { pts: [S, E, W, T].map(mir), dirs: dirs.map(mir), up: mir(up) };
  }

  private updateFeathers() {
    const { fold, flap } = this.pose;
    const chains = { 1: this.chain(1, fold, flap), [-1]: this.chain(-1, fold, flap) } as any;
    const m = this.tmpM, q = new Quaternion(), sc = new Vector3(), P = new Vector3();
    const X = new Vector3(), Y = new Vector3(), Z = new Vector3();
    this.feathers.forEach((f, i) => {
      if (f.wing === 0) {
        // tail fan at the tail tip, pointing back, spreading more in flight
        const spread = MathUtils.lerp(1, 0.1, fold);
        Z.set(Math.sin(f.fan * spread), MathUtils.lerp(0.12, -0.08, fold), -Math.cos(f.fan * spread)).normalize();
        Y.set(0, 1, 0.12).normalize();
        P.set((f.t - 0.5) * 0.06, 0.125 + f.layer * 0.002, -0.46);
      } else {
        const c = chains[f.wing];
        const a = c.pts[f.seg], b = c.pts[f.seg + 1];
        P.copy(a).lerp(b, f.t);
        const d = c.dirs[f.seg];
        const side = f.wing;
        // backward direction in the wing plane
        const back = new Vector3().crossVectors(side > 0 ? c.up : d, side > 0 ? d : c.up).normalize();
        const spreadDir = back.clone().multiplyScalar(Math.cos(f.fan)).addScaledVector(d, Math.sin(f.fan)).normalize();
        // folded: each feather lies on the body side at its own spot, pointing back, stacked by layer
        const fp = this.foldCache[i] ??= (() => {
          const S = this.surface(f.fs, f.ft, side);
          const dir = S.back.clone().addScaledVector(S.up, f.tilt).normalize();
          const pos = S.p.clone().addScaledVector(S.n, 0.02 + f.layer * 0.0035);
          return { pos, dir, up: S.n.clone() };
        })();
        Z.copy(spreadDir).lerp(fp.dir, fold).normalize();
        Y.copy(c.up).lerp(fp.up, fold).normalize();
        P.addScaledVector(c.up, (f.layer * 0.004 + 0.005) * (1 - fold));
        P.lerp(fp.pos, fold);
      }
      X.crossVectors(Y, Z).normalize();
      Y.crossVectors(Z, X).normalize();
      m.makeBasis(X, Y, Z);
      q.setFromRotationMatrix(m);
      sc.set(f.width, 1, f.len);
      m.compose(P, q, sc);
      this.featherMesh.setMatrixAt(i, m);
    });
    this.featherMesh.instanceMatrix.needsUpdate = true;

    // leading-edge tubes follow shoulder -> elbow -> wrist -> tip
    for (const [k, wing] of [[0, 1], [1, -1]] as const) {
      const c = chains[wing];
      const curve = new CatmullRomCurve3(c.pts);
      const mesh = this.leadingEdge[k];
      const pos = mesh.geometry.attributes.position;
      const rings = 25, rad = 11;
      for (let r = 0; r < rings; r++) {
        const s = r / (rings - 1);
        const p = curve.getPointAt(s), t = curve.getTangentAt(s);
        const side = new Vector3().crossVectors(t, c.up).normalize();
        const radius = MathUtils.lerp(0.045, 0.012, s);
        for (let j = 0; j < rad; j++) {
          const a = (j / (rad - 1)) * Math.PI * 2;
          const v = p.clone().addScaledVector(c.up, Math.cos(a) * radius * 0.6).addScaledVector(side, Math.sin(a) * radius);
          pos.setXYZ(r * rad + j, v.x, v.y, v.z);
        }
      }
      pos.needsUpdate = true;
      mesh.geometry.computeVertexNormals();
      mesh.visible = fold < 0.6;
    }
  }

  // ---------------------------------------------------------------- animation
  /** Idle behaviour on a perch: breathing, looking around, the odd gape and stretch. */
  updateIdle(dt: number) {
    this.t += dt;
    const p = this.pose;
    p.fold += (1 - p.fold) * (1 - Math.exp(-dt * 6));
    p.flap *= Math.exp(-dt * 8);
    for (const l of this.legs) { l.scale.setScalar(1); l.rotation.x = 0; }
    p.breathe = Math.sin(this.t * 1.6) * 0.5 + 0.5;
    if (this.t > this.nextLook) {
      this.lookTarget.yaw = (Math.random() - 0.5) * 1.4;
      this.lookTarget.pitch = (Math.random() - 0.5) * 0.35;
      this.nextLook = this.t + 1.5 + Math.random() * 3.5;
    }
    const k = 1 - Math.exp(-dt * 4);
    p.headYaw += (this.lookTarget.yaw - p.headYaw) * k;
    p.headPitch += (this.lookTarget.pitch - p.headPitch) * k;
    // a "bill throw": stretch the pouch over the breast every so often
    if (this.t > this.nextGape) { this.gape = 1; this.nextGape = this.t + 9 + Math.random() * 10; }
    this.gape = Math.max(0, this.gape - dt * 0.6);
    p.pouch = Math.sin(Math.min(1, this.gape) * Math.PI) * 0.8;
    this.apply();
  }

  /** Natural colour variants and one small accessory (design doc: realism first). */
  setLook(variant: number, accessory: 'none' | 'band' | 'bandana') {
    const tints: Array<[number, number, number]> = [[1, 1, 1], [1.4, 1.34, 1.25], [0.68, 0.66, 0.64], [1.25, 1.15, 1.05]];
    const tv = tints[variant] ?? tints[0];
    this.uBody.value.setRGB(tv[0], tv[1], tv[2]);
    this.uYoung.value = variant === 3 ? 1 : 0;
    this.accessories.clear();
    this.band?.removeFromParent();
    this.band = null;
    if (accessory === 'band' && this.legs[1]) {
      this.band = new Mesh(new CylinderGeometry(0.017, 0.017, 0.022, 12, 1, true), new MeshStandardNodeMaterial({ color: 0xd8b02a, roughness: 0.3, metalness: 0.6, side: DoubleSide }));
      this.band.position.set(0, 0.035, 0);
      this.legs[1].add(this.band);
    }
    if (accessory === 'bandana') {
      const P = this.spine.getPointAt(0.8), T = this.spine.getTangentAt(0.8);
      const knot = new Mesh(new CylinderGeometry(0.055, 0.06, 0.05, 20, 1, true), new MeshStandardNodeMaterial({ color: 0xa8322a, roughness: 0.85, side: DoubleSide }));
      knot.position.copy(P);
      knot.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), T);
      const tri = new Mesh(new ConeGeometry(0.05, 0.09, 3), knot.material);
      tri.position.copy(P).add(new Vector3(0, -0.05, 0.05));
      tri.rotation.x = Math.PI;
      tri.scale.set(1, 1, 0.3);
      this.accessories.add(knot, tri);
    }
    if (!this.accessories.parent) this.root.add(this.accessories);
  }

  /** Free GPU resources (crew birds that leave); the shared feather atlas stays. */
  dispose() {
    this.root.removeFromParent();
    this.root.traverse((o: any) => {
      if (!o.isMesh) return;
      o.geometry?.dispose();
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) m?.dispose();
    });
  }

  /** Flight pose: wings spread (fold 0) to half-tucked for dives, flap -1..1, legs tucked. */
  updateFlight(dt: number, o: { fold: number; flap: number; legs: number; pouch: number; lookYaw: number }) {
    this.t += dt;
    const p = this.pose;
    const k = 1 - Math.exp(-dt * 10);
    p.fold += (o.fold - p.fold) * k;
    p.flap = o.flap;
    p.pouch += (o.pouch - p.pouch) * k;
    p.headYaw += (o.lookYaw - p.headYaw) * k;
    p.headPitch += (0.12 - p.headPitch) * k;
    p.breathe = 0;
    for (const l of this.legs) {
      l.scale.setScalar(Math.max(0.001, o.legs));
      l.rotation.x = (1 - o.legs) * 1.2;
    }
    this.apply();
  }

  apply() {
    const p = this.pose;
    const pitch = p.headPitch - p.pouch * 0.5;
    this.head.rotation.order = 'YXZ';
    this.head.rotation.set(pitch, p.headYaw, 0);
    this.uHeadYaw.value = p.headYaw;
    this.uHeadPitch.value = pitch;
    this.uPouch.value = Math.max(p.pouch, this.carry);
    this.root.scale.set(1 + p.breathe * 0.006, 1 + p.breathe * 0.01, 1);
    this.updateFeathers();
  }
}
