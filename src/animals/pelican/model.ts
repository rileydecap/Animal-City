// @ts-nocheck
// Procedural brown pelican. Real proportions (about 1.2 m long, 2 m wingspan),
// body plumage as shell layers, wings and tail as individual feather cards on a
// simple wing rig, a stretchable throat pouch, glossy eyes and webbed feet.
import {
  Group, Mesh, InstancedMesh, BufferGeometry, Float32BufferAttribute, InstancedBufferAttribute, PlaneGeometry,
  SphereGeometry, CylinderGeometry, MeshStandardNodeMaterial, MeshPhysicalNodeMaterial, Vector3, Matrix4, Quaternion,
  CatmullRomCurve3, DoubleSide, Object3D, Color, MathUtils,
} from 'three/webgpu';
import {
  Fn, attribute, uniform, float, vec2, vec3, vec4, mix, smoothstep, positionLocal, normalLocal, instanceIndex, hash,
  floor, fract, abs, length, time, sin, cos, texture, uv, clamp, pow, max, color, step, mx_noise_float, frontFacing,
  normalView, dot, positionWorld, select,
} from 'three/tsl';
import { makeFeatherAtlas, ATLAS_COLS } from './featherAtlas';
import { uWetness, uWind } from '../../render/uniforms';
import type { Preset } from '../../core/quality';

const C = (h: number) => new Color(h); // sRGB hex -> linear Color

// Plumage palette (adult brown pelican, early breeding).
const PAL = {
  crown: C(0xe9dca2), head: C(0xf1ece0), foreneck: C(0xeae4d6), hindneck: C(0x3e2417),
  back: C(0x77706a), backEdge: C(0xb9b3a8), belly: C(0x3a3530), tail: C(0x4a4540),
  primary: C(0x1f1c1a), secondary: C(0x2f2a26), covert: C(0x8a837a), covertEdge: C(0xc8c2b5), under: C(0x9a948b),
  bill: C(0x8f8476), billTip: C(0xb5785a), pouch: C(0x2c2b26), skin: C(0x6f5a55), feet: C(0x2a2927),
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
    let side = new Vector3().crossVectors(T, up);
    if (side.lengthSq() < 1e-6) side = frames.binormals[i].clone();
    side.normalize();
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
    idx.push(a, a + 1, b, b, a + 1, b + 1);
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
  private head = new Group();
  private feathers: FeatherDef[] = [];
  private featherMesh!: InstancedMesh;
  private leadingEdge: Mesh[] = [];
  private shoulder = { r: new Vector3(0.1, 0.17, 0.12), l: new Vector3(-0.1, 0.17, 0.12) };
  private tmpM = new Matrix4();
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
  /** Colour from body-loft coordinates: s = tail(0) -> head base(1), a = angle (0.25 = top, 0.75 = belly). */
  private plumageColor(s: any, a: any) {
    const top = cos(a.sub(0.25).mul(Math.PI * 2)).mul(0.5).add(0.5); // 1 on the back, 0 on the belly
    const neck = smoothstep(0.62, 0.7, s);
    // body: silvery-brown back, darker belly
    const body = mix(color(PAL.belly), color(PAL.back), smoothstep(0.25, 0.75, top));
    // neck: white front, chestnut stripe down the back of the neck
    const hind = smoothstep(0.6, 0.85, top).mul(smoothstep(0.66, 0.74, s));
    const neckCol = mix(color(PAL.foreneck), color(PAL.hindneck), hind);
    // a white collar band where neck meets breast
    let col = mix(body, neckCol, neck);
    col = mix(col, color(PAL.tail), smoothstep(0.12, 0.0, s));
    return col;
  }

  private buildBody() {
    // Spine: tail tip -> body -> shoulders -> S-curved neck resting on the shoulders.
    const spine = new CatmullRomCurve3([
      new Vector3(0, 0.08, -0.52), new Vector3(0, 0.1, -0.36), new Vector3(0, 0.11, -0.16), new Vector3(0, 0.13, 0.04),
      new Vector3(0, 0.17, 0.18), new Vector3(0, 0.25, 0.25), new Vector3(0, 0.36, 0.25), new Vector3(0, 0.45, 0.19),
      new Vector3(0, 0.5, 0.12),
    ], false, 'centripetal');
    const prof: Profile = (s) => {
      const body = Math.sin(MathUtils.clamp((s - 0.02) / 0.62, 0, 1) * Math.PI);
      const w = 0.03 + 0.15 * Math.pow(body, 0.7) * (s < 0.62 ? 1 : 0) + (s >= 0.6 ? MathUtils.lerp(0.09, 0.055, MathUtils.smoothstep(s, 0.6, 0.78)) : 0) * MathUtils.smoothstep(s, 0.52, 0.62);
      const h = 0.025 + 0.14 * Math.pow(body, 0.75) * (s < 0.62 ? 1 : 0) + (s >= 0.6 ? MathUtils.lerp(0.09, 0.06, MathUtils.smoothstep(s, 0.6, 0.78)) : 0) * MathUtils.smoothstep(s, 0.52, 0.62);
      return { w, h, dy: s < 0.6 ? -0.03 * body : 0 };
    };
    const g = loft(spine, prof, 72, 40);
    this.bodyGeo = g;

    // Base skin layer
    const base = new MeshPhysicalNodeMaterial({ roughness: 0.85, sheen: 0.6, sheenRoughness: 0.5 });
    const sp = attribute('sp', 'vec2');
    base.colorNode = this.plumageColor(sp.x, sp.y).mul(0.7).mul(mix(float(1), float(0.55), uWetness));
    base.sheenColorNode = vec3(0.35, 0.33, 0.3);
    const body = new Mesh(g, base);
    this.root.add(body);

    // Shell layers: one instanced draw, each instance one layer.
    const N = this.preset.featherShells;
    const shell = new MeshStandardNodeMaterial({ roughness: 0.8, alphaTest: 0.5, side: DoubleSide });
    const L = float(instanceIndex).add(1).div(N); // 0..1 layer height
    const thick = float(0.016).mul(smoothstep(0.0, 0.08, sp.x)).mul(mix(float(1), float(0.5), smoothstep(0.66, 0.8, sp.x)));
    const wetClump = mix(float(1), float(0.55), uWetness);
    shell.positionNode = Fn(() => {
      const wind = mx_noise_float(positionLocal.mul(9).add(time.mul(vec3(1.3, 0.4, 0.9)))).mul(0.0025).mul(L.mul(L));
      const back = vec3(0, -0.004, -0.006).mul(L.mul(L)); // feathers lie back and droop slightly
      return positionLocal.add(normalLocal.mul(L.mul(thick).mul(wetClump))).add(back).add(uWind.mul(wind));
    })();
    shell.colorNode = Fn(() => {
      // Overlapping contour feathers in staggered rows, pointing toward the tail.
      const rows = mix(float(90), float(160), smoothstep(0.6, 0.8, sp.x));
      const cols = float(64);
      const row = floor(sp.x.mul(rows));
      const cu = sp.y.mul(cols).add(row.mul(0.5));
      const cell = vec2(fract(cu).sub(0.5), fract(sp.x.mul(rows)));
      const id = hash(floor(cu).add(row.mul(97.13)));
      // feather shape: rounded tip toward the tail (cell.y small)
      const shape = float(1).sub(length(vec2(cell.x.mul(2.0), cell.y.sub(0.35).mul(1.6))));
      const strands = hash(floor(vec2(cell.x.mul(24), cell.y.mul(6)).add(id.mul(31))).dot(vec2(1, 57)));
      const a = clamp(shape.mul(1.6).add(0.25), 0, 1).mul(strands.mul(0.6).add(0.55));
      const pc = this.plumageColor(sp.x, sp.y);
      // pale fringes on back feathers give the silvery scalloped look
      const top = cos(sp.y.sub(0.25).mul(Math.PI * 2)).mul(0.5).add(0.5);
      const fringe = smoothstep(0.0, 0.25, shape).oneMinus().mul(smoothstep(0.55, 0.85, top)).mul(smoothstep(0.62, 0.3, sp.x));
      let c = mix(pc, color(PAL.backEdge), fringe.mul(0.7));
      c = c.mul(id.mul(0.18).add(0.88));
      // self shadowing: inner layers darker
      c = c.mul(mix(float(0.45), float(1.05), L));
      c = c.mul(mix(float(1), float(0.55), uWetness));
      return vec4(c, step(L, a));
    })();
    shell.opacityNode = shell.colorNode.a;
    shell.roughnessNode = mix(float(0.85), float(0.4), uWetness);
    const shells = new InstancedMesh(g, shell, N);
    const I = new Matrix4();
    for (let i = 0; i < N; i++) shells.setMatrixAt(i, I);
    shells.frustumCulled = false;
    this.root.add(shells);
  }
  private bodyGeo!: BufferGeometry;

  private buildHead() {
    const H = this.head;
    H.position.set(0, 0.52, 0.12);
    this.root.add(H);
    // skull: slightly elongated, flat crown
    const skullG = new SphereGeometry(1, 32, 24);
    skullG.scale(0.052, 0.058, 0.085);
    const skullM = new MeshPhysicalNodeMaterial({ roughness: 0.8, sheen: 0.7, sheenRoughness: 0.4 });
    skullM.colorNode = mix(color(PAL.head), color(PAL.crown), smoothstep(0.02, 0.05, positionLocal.y)).mul(mix(float(1), float(0.7), uWetness));
    skullM.sheenColorNode = vec3(0.6, 0.58, 0.5);
    const skull = new Mesh(skullG, skullM);
    skull.position.set(0, 0.0, 0.02);
    H.add(skull);
    // short crest feathers at the back of the crown
    // eyes: pale iris, black pupil, wet clearcoat, bare skin ring
    const eyeM = new MeshPhysicalNodeMaterial({ roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.02 });
    eyeM.colorNode = Fn(() => {
      const d = length(uv().sub(vec2(0.5, 0.5)).mul(vec2(2, 1)));
      const pupil = smoothstep(0.07, 0.09, abs(uv().y.sub(0.5)).mul(2).max(abs(uv().x.sub(0.25)).mul(1.0)));
      const ring = smoothstep(0.0, 0.02, abs(uv().x.sub(0.25)).sub(0.12).max(0));
      return mix(vec3(0.02), mix(vec3(0.78, 0.84, 0.86), color(PAL.skin), ring), pupil);
    })();
    for (const side of [-1, 1]) {
      const eye = new Mesh(new SphereGeometry(0.0095, 20, 14), eyeM);
      eye.position.set(side * 0.043, 0.006, 0.05);
      eye.rotation.y = side * Math.PI / 2;
      H.add(eye);
      // bare skin patch around the eye
      const patch = new Mesh(new SphereGeometry(0.016, 16, 10), new MeshStandardNodeMaterial({ color: PAL.skin, roughness: 0.55 }));
      patch.scale.set(0.5, 0.85, 1.2);
      patch.position.set(side * 0.038, 0.004, 0.055);
      H.add(patch);
    }
    this.buildBill(H);
  }

  private buildBill(H: Group) {
    // Bill points forward and down, resting along the front of the neck.
    const L = 0.33;
    const dir = new Vector3(0, -0.55, 1).normalize();
    const base = new Vector3(0, -0.012, 0.085);
    const tip = base.clone().addScaledVector(dir, L);
    // upper mandible
    const upCurve = new CatmullRomCurve3([base, base.clone().lerp(tip, 0.5).add(new Vector3(0, 0.006, 0)), tip.clone().add(new Vector3(0, 0.004, 0))]);
    const upG = loft(upCurve, (s) => ({ w: MathUtils.lerp(0.03, 0.019, Math.pow(s, 0.6)) + (s > 0.85 ? 0.004 : 0), h: MathUtils.lerp(0.024, 0.009, s) }), 40, 20);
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
      H.add(new Mesh(loft(c, () => ({ w: 0.005, h: 0.006 }), 24, 8), ramM));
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
      return positionLocal.add(vec3(0, -1, 0.15).mul(bulge.mul(pouchAmt).mul(0.13))).add(normalLocal.mul(bulge.mul(pouchAmt).mul(0.02)));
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
      g.position.set(side * 0.06, -0.04, 0.02);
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
        F.push({ wing, kind: 0, seg: 2, t: 0.1 + t * 0.85, fan: 0.25 + t * 1.15, len: 0.27 + t * 0.12 - (i === 9 ? 0.04 : 0), width: 0.075, layer: 1 + i * 0.05, tint: PAL.primary, tintEdge: PAL.primary, bend: -0.06, fold: 30 + i });
      }
      // secondaries along the forearm, tertials on the humerus
      for (let i = 0; i < 16; i++) {
        const t = i / 15;
        F.push({ wing, kind: 1, seg: 1, t: 1 - t * 0.95, fan: 0.12 - t * 0.12, len: 0.25 - t * 0.02, width: 0.085, layer: 1.6 - i * 0.02, tint: PAL.secondary, tintEdge: PAL.covert, bend: -0.03, fold: 10 + i });
      }
      for (let i = 0; i < 7; i++) {
        const t = i / 6;
        F.push({ wing, kind: 1, seg: 0, t: 1 - t * 0.85, fan: -0.05 - t * 0.35, len: 0.21 - t * 0.04, width: 0.085, layer: 1.9 - i * 0.02, tint: PAL.back, tintEdge: PAL.covertEdge, bend: -0.02, fold: i });
      }
      // greater coverts over the secondaries and primary coverts on the hand
      for (let i = 0; i < 16; i++) {
        const t = i / 15;
        F.push({ wing, kind: 2, seg: 1, t: 1 - t * 0.95, fan: 0.1 - t * 0.1, len: 0.12, width: 0.06, layer: 3, tint: PAL.covert, tintEdge: PAL.covertEdge, bend: -0.01, fold: 50 + i });
      }
      for (let i = 0; i < 8; i++) {
        const t = i / 7;
        F.push({ wing, kind: 2, seg: 2, t: 0.05 + t * 0.7, fan: 0.35 + t * 0.9, len: 0.13, width: 0.055, layer: 3, tint: PAL.secondary, tintEdge: PAL.covert, bend: -0.01, fold: 70 + i });
      }
      // median and lesser coverts: rows of short feathers covering the leading edge
      for (let row = 0; row < 3; row++) for (let i = 0; i < 18; i++) {
        const t = i / 17;
        const seg = (t < 0.4 ? 0 : 1) as 0 | 1;
        const tt = seg === 0 ? t / 0.4 : (t - 0.4) / 0.6;
        F.push({ wing, kind: 2, seg, t: tt, fan: 0.05, len: 0.08 - row * 0.015, width: 0.05, layer: 4 + row, tint: PAL.covert, tintEdge: PAL.covertEdge, bend: 0.0, fold: 90 + row * 20 + i });
      }
    }
    // tail: 12 rectrices
    for (let i = 0; i < 12; i++) {
      const t = i / 11;
      F.push({ wing: 0, kind: 3, seg: 0, t, fan: (t - 0.5) * 0.9, len: 0.15 - Math.abs(t - 0.5) * 0.03, width: 0.05, layer: 1 + Math.abs(t - 0.5), tint: PAL.tail, tintEdge: PAL.back, bend: -0.02, fold: 0 });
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
    const auv = vec2(uv().x.add(kind).div(ATLAS_COLS), uv().y);
    const tex = texture(atlas, auv);
    m.colorNode = Fn(() => {
      const lum = tex.r;
      // edges of the vane pick up the paler edge tint; underside is lighter grey
      const edgeAmt = smoothstep(0.35, 0.5, abs(uv().x.sub(0.5)));
      const top = mix(tint, edge, edgeAmt.mul(0.8));
      const c = select(frontFacing, top, mix(top, color(PAL.under), 0.55));
      return c.mul(lum.mul(1.4).add(0.25)).mul(mix(float(1), float(0.6), uWetness));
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
        const spread = MathUtils.lerp(1, 0.35, fold);
        Z.set(Math.sin(f.fan * spread), 0.12, -Math.cos(f.fan * spread)).normalize();
        Y.set(0, 1, 0.12).normalize();
        P.set((f.t - 0.5) * 0.06, 0.08 + f.layer * 0.002, -0.47);
      } else {
        const c = chains[f.wing];
        const a = c.pts[f.seg], b = c.pts[f.seg + 1];
        P.copy(a).lerp(b, f.t);
        const d = c.dirs[f.seg];
        const side = f.wing;
        // backward direction in the wing plane
        const back = new Vector3().crossVectors(side > 0 ? c.up : d, side > 0 ? d : c.up).normalize();
        const spreadDir = back.clone().multiplyScalar(Math.cos(f.fan)).addScaledVector(d, Math.sin(f.fan)).normalize();
        // folded: feathers lie along the body side pointing back, stacked
        const foldDir = new Vector3(side * 0.06, 0.04 + f.layer * 0.005, -1).normalize();
        Z.copy(spreadDir).lerp(foldDir, fold).normalize();
        const foldUp = new Vector3(side * 0.9, 0.45, 0).normalize();
        Y.copy(c.up).lerp(foldUp, fold).normalize();
        P.addScaledVector(Y, f.layer * 0.004 + 0.005);
        if (fold > 0.5) P.addScaledVector(new Vector3(side, 0.3, 0).normalize(), (f.layer * 0.003) * fold);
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
    }
  }

  // ---------------------------------------------------------------- animation
  /** Idle behaviour on a perch: breathing, looking around, the odd gape and stretch. */
  updateIdle(dt: number) {
    this.t += dt;
    const p = this.pose;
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

  apply() {
    const p = this.pose;
    this.head.rotation.set(p.headPitch - p.pouch * 0.5, p.headYaw, 0);
    this.uPouch.value = p.pouch;
    this.root.scale.set(1 + p.breathe * 0.006, 1 + p.breathe * 0.01, 1);
    this.updateFeathers();
  }
}
