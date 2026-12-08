// @ts-nocheck
// One harbour block: stone quay and street, the main pier, the rotten old
// pier where the pelican village will grow, moored fishing boats, a fish
// market front, warehouses and houses, lamps, ropes, crates and a skyline.
import {
  Group, Mesh, InstancedMesh, Object3D, Vector3, Color, PointLight, TubeGeometry, CatmullRomCurve3, CylinderGeometry,
  SphereGeometry, MeshStandardNodeMaterial, MeshBasicNodeMaterial, BoxGeometry, PlaneGeometry, DoubleSide, CanvasTexture,
  SRGBColorSpace, ConeGeometry, TorusGeometry, BufferGeometry, Float32BufferAttribute,
} from 'three/webgpu';
import { float, vec3, mix, uniform, positionWorld, floor, smoothstep, texture, uv, color, attribute, instanceIndex, time, sin, length, atan, abs, mx_noise_float } from 'three/tsl';
import { h11 } from '../render/tslutil';
import { makePBR, Tex } from '../render/materials';
import { box, piling, placed, merge, ropeCurvePoints, hull, worldUV } from './geo';
import { mulberry32, PNoise } from '../render/texgen';
import { uDaylight, uWetness } from '../render/uniforms';
import type { Preset } from '../core/quality';

export const DECK_Y = 2.0; // pier deck height above mean water
export const QUAY_Y = 2.4;
export const QUAY_Z = -26; // front edge of the quay (north side of the harbour)

export interface Boat { group: Group; base: Vector3; phase: number; yaw: number }

/** Axis-aligned solid for flight collision. `land` marks a top you can perch on. */
export interface Solid { min: Vector3; max: Vector3; name: string; land: boolean; roofH?: number }

/** Top of a solid at x (pitched roofs slope down from a ridge that runs along z). */
export function solidTop(s: Solid, x: number) {
  if (!s.roofH) return s.max.y;
  const cx = (s.min.x + s.max.x) / 2, hw = (s.max.x - s.min.x) / 2;
  return s.max.y - s.roofH * Math.min(1, Math.abs(x - cx) / hw);
}

export class Harbor {
  readonly root = new Group();
  readonly boats: Boat[] = [];
  readonly lamps: { pos: Vector3; light: PointLight | null; bulb: Mesh }[] = [];
  /** Where the pelican sits in the Phase 0 showcase: the top of an old piling. */
  readonly perch = new Vector3();
  readonly uNight = uniform(0);
  /** Simple collision volumes for flight (buildings, quay, piers, pilings, boats). */
  readonly solids: Solid[] = [];
  /** Named landmarks for jobs and the compass. */
  readonly places: Record<string, Vector3> = {};
  private rnd = mulberry32(7);
  private solid(name: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, land = true) {
    this.solids.push({ name, land, min: new Vector3(Math.min(x0, x1), y0, Math.min(z0, z1)), max: new Vector3(Math.max(x0, x1), y1, Math.max(z0, z1)) });
  }

  constructor(private preset: Preset) {
    this.buildQuay();
    this.buildMainPier();
    this.buildOldPier();
    this.buildBoats();
    this.buildBuildings();
    this.buildProps();
    this.buildLamps();
    this.buildSkyline();
    this.root.traverse((o: any) => { if (o.isMesh && !o.userData.noShadow) { o.castShadow = true; o.receiveShadow = true; } });
  }

  private mat(name: string, maps: any, opts: any = {}) { return makePBR(maps, opts); }

  // ------------------------------------------------------------------ quay
  private buildQuay() {
    const stone = makePBR(Tex.stone(), { repeat: [0.45, 0.45], porosity: 0.35, puddles: true, tideBand: true });
    const W = 160, D = 40;
    this.solid('quay', -W / 2, -4, QUAY_Z - D, W / 2, QUAY_Y, QUAY_Z);
    // sea wall: front face from below water to quay level; top is the street
    const wall = new Mesh(worldUV(new BoxGeometry(W, QUAY_Y + 4, D), 0.45, new Vector3(0, -(QUAY_Y + 4) / 2 + QUAY_Y, 0)), stone);
    wall.position.set(0, QUAY_Y - (QUAY_Y + 4) / 2, QUAY_Z - D / 2);
    wall.receiveShadow = true; wall.castShadow = true;
    this.root.add(wall);
    // granite coping stones along the edge
    const coping = new Mesh(box(W, 0.3, 0.7, 0.5), stone);
    coping.position.set(0, QUAY_Y + 0.15, QUAY_Z - 0.3);
    coping.receiveShadow = coping.castShadow = true;
    this.root.add(coping);
    // a slipway ramp down into the water near the market
    const ramp = new Mesh(box(6, 0.4, 12, 0.45), stone);
    ramp.position.set(-30, 0.6, QUAY_Z + 4.5);
    ramp.rotation.x = 0.33;
    ramp.receiveShadow = true;
    this.root.add(ramp);
  }

  // ------------------------------------------------------------------ piers
  private pilingField(spots: Array<[number, number, number, number]>, radius: number) {
    // spots: x, z, topY, seed. Group pilings into a few shared variants for instancing.
    const variants = 4;
    const mat = makePBR(Tex.piling(), { repeat: [1, 1], porosity: 0.55, tideBand: true });
    for (let v = 0; v < variants; v++) {
      const list = spots.filter((_, i) => i % variants === v);
      if (!list.length) continue;
      const H = 8;
      const g = piling(radius, H, 100 + v);
      g.translate(0, H / 2, 0);
      const inst = new InstancedMesh(g, [mat, this.endGrain(), this.endGrain()], list.length);
      const o = new Object3D();
      list.forEach(([x, z, top, seed], i) => {
        o.position.set(x, top - H, z);
        o.rotation.set((seed % 7) * 0.004, seed * 1.3, (seed % 5) * 0.004);
        o.scale.set(1, 1, 1);
        o.updateMatrix();
        inst.setMatrixAt(i, o.matrix);
      });
      inst.castShadow = inst.receiveShadow = true;
      this.root.add(inst);
    }
  }

  private endGrainMat: any = null;
  /** Sawn top of a piling: growth rings, radial cracks, weathered grey. */
  endGrain() {
    if (this.endGrainMat) return this.endGrainMat;
    const m = new MeshStandardNodeMaterial({ roughness: 0.85 });
    const p = uv().sub(0.5);
    const r = length(p);
    const ang = atan(p.y, p.x);
    const rings = sin(r.mul(140).add(mx_noise_float(p.mul(6)).mul(3))).mul(0.5).add(0.5);
    const crack = smoothstep(0.035, 0.0, abs(sin(ang.mul(3).add(mx_noise_float(p.mul(4)).mul(2))))).mul(smoothstep(0.05, 0.4, r));
    const base = mix(vec3(0.16, 0.14, 0.12), vec3(0.3, 0.28, 0.25), rings.mul(0.5).add(mx_noise_float(p.mul(20)).mul(0.25)));
    m.colorNode = base.mul(float(1).sub(crack.mul(0.7))).mul(float(1).sub(uWetness.mul(0.4)));
    m.roughnessNode = mix(float(0.85), float(0.25), uWetness);
    this.endGrainMat = m;
    return m;
  }

  private buildMainPier() {
    const x0 = 0, len = 46, width = 4.2;
    const z0 = QUAY_Z, z1 = QUAY_Z + len;
    this.solid('main pier', x0 - width / 2, DECK_Y - 0.4, z0, x0 + width / 2, DECK_Y + 0.06, z1);
    this.places['main pier end'] = new Vector3(x0, DECK_Y + 0.06, z1 - 1.5);
    const deckMat = makePBR(Tex.deck(), { repeat: [1, 1], porosity: 0.7, puddles: true });
    // deck slab: planks run across the pier; texture has 4 planks per 0.8 m tile
    const g = new BoxGeometry(width, 0.12, len);
    const uvA = g.attributes.uv, pA = g.attributes.position, nA = g.attributes.normal;
    for (let i = 0; i < pA.count; i++) {
      const x = pA.getX(i), z = pA.getZ(i), y = pA.getY(i);
      if (Math.abs(nA.getY(i)) > 0.5) uvA.setXY(i, (x + width / 2) / 4.0, (z + len / 2) / 0.8);
      else uvA.setXY(i, (x + z) / 4.0, y * 2);
    }
    const deck = new Mesh(g, deckMat);
    deck.position.set(x0, DECK_Y, (z0 + z1) / 2);
    deck.receiveShadow = deck.castShadow = true;
    this.root.add(deck);
    // stringers and cross beams under the deck
    const beamMat = makePBR(Tex.piling(), { repeat: [1, 1], porosity: 0.6 });
    const beams: BufferGeometry[] = [];
    for (const sx of [-width / 2 + 0.15, 0, width / 2 - 0.15]) beams.push(placed(box(0.22, 0.3, len, 1), [x0 + sx, DECK_Y - 0.21, (z0 + z1) / 2]));
    for (let z = z0 + 1.2; z < z1; z += 3) beams.push(placed(box(width + 0.5, 0.28, 0.24, 1), [x0, DECK_Y - 0.45, z]));
    // diagonal bracing between pilings
    for (let z = z0 + 1.2; z < z1 - 3; z += 6) {
      for (const sx of [-1, 1]) beams.push(placed(box(0.12, 3.4, 0.22, 1), [x0 + sx * (width / 2 + 0.25), DECK_Y - 1.8, z + 1.5], [0.85, 0, 0]));
    }
    const bm = new Mesh(merge(beams), beamMat);
    bm.castShadow = bm.receiveShadow = true;
    this.root.add(bm);
    // pilings in rows of three
    const spots: Array<[number, number, number, number]> = [];
    let s = 1;
    for (let z = z0 + 1.2; z <= z1 + 0.1; z += 3) for (const sx of [-1, 0, 1]) spots.push([x0 + sx * (width / 2 + 0.2), z, DECK_Y - 0.4 + (sx ? 0.9 : 0), s++]);
    this.pilingField(spots, 0.19);
    // timber rail posts along one side + a rope rail
    const posts: BufferGeometry[] = [];
    const railPts: Vector3[] = [];
    for (let z = z0 + 1.2; z <= z1; z += 3) {
      posts.push(placed(box(0.14, 1.0, 0.14, 1), [x0 + width / 2 - 0.12, DECK_Y + 0.55, z]));
      railPts.push(new Vector3(x0 + width / 2 - 0.12, DECK_Y + 0.95, z));
    }
    const pm = new Mesh(merge(posts), beamMat);
    pm.castShadow = true;
    this.root.add(pm);
    for (let i = 0; i < railPts.length - 1; i++) this.addRope(railPts[i], railPts[i + 1], 0.12, 0.022);
    // ladder down to the water at the end
    const ladder: BufferGeometry[] = [];
    for (const sx of [-0.25, 0.25]) ladder.push(placed(box(0.06, 3.2, 0.06, 1), [x0 - 1 + sx, DECK_Y - 1.5, z1 + 0.35]));
    for (let y = -1.2; y < 1.8; y += 0.35) ladder.push(placed(new CylinderGeometry(0.02, 0.02, 0.5, 6).rotateZ(Math.PI / 2), [x0 - 1, y, z1 + 0.35]));
    const lm = new Mesh(merge(ladder), makePBR(Tex.corrugated(), { metalness: 0.6, porosity: 0.1 }));
    this.root.add(lm);
  }

  private buildOldPier() {
    // The rotten pier: some planks missing, others warped; leaning pilings, a
    // couple of lone pilings standing out in the water. The village starts here.
    const x0 = 24, len = 30, width = 3.2;
    const z0 = QUAY_Z, z1 = QUAY_Z + len;
    this.solid('old pier', x0 - width / 2, DECK_Y - 0.4, z0, x0 + width / 2, DECK_Y + 0.04, z1);
    this.places['old pier'] = new Vector3(x0, DECK_Y + 0.04, z0 + 4);
    const r = this.rnd;
    const deckMat = makePBR(Tex.deck(), { repeat: [1, 1], porosity: 0.8, puddles: false, tint: 0x9a948a });
    const plankG = new BoxGeometry(width, 0.07, 0.19);
    const uvA = plankG.attributes.uv;
    for (let i = 0; i < uvA.count; i++) uvA.setXY(i, uvA.getX(i) * (width / 4), uvA.getY(i) * 0.24 + 0.0);
    const N = Math.floor(len / 0.21);
    const inst = new InstancedMesh(plankG, deckMat, N);
    const o = new Object3D();
    let k = 0;
    for (let i = 0; i < N; i++) {
      const z = z0 + 0.2 + i * 0.21;
      const decay = (z - z0) / len; // more rot further out
      if (r() < decay * 0.45) continue; // missing plank
      const broken = r() < decay * 0.3;
      o.position.set(x0 + (broken ? (r() - 0.5) * 0.8 : (r() - 0.5) * 0.04), DECK_Y - 0.02 - (broken ? r() * 0.25 : 0), z);
      o.rotation.set((r() - 0.5) * 0.04, (r() - 0.5) * 0.03 + (broken ? (r() - 0.5) * 0.3 : 0), (r() - 0.5) * (broken ? 0.4 : 0.03));
      o.scale.set(broken ? 0.4 + r() * 0.5 : 1, 1, 1);
      o.updateMatrix();
      inst.setMatrixAt(k++, o.matrix);
    }
    inst.count = k;
    inst.castShadow = inst.receiveShadow = true;
    this.root.add(inst);
    const beamMat = makePBR(Tex.piling(), { porosity: 0.6, tint: 0xb0a89c });
    const beams: BufferGeometry[] = [];
    for (const sx of [-width / 2 + 0.15, width / 2 - 0.15]) beams.push(placed(box(0.2, 0.26, len * 0.85, 1), [x0 + sx, DECK_Y - 0.17, z0 + len * 0.42], [0.01, 0, 0]));
    for (let z = z0 + 1.0; z < z1; z += 3) if (r() > 0.2) beams.push(placed(box(width + 0.4, 0.24, 0.2, 1), [x0, DECK_Y - 0.4, z], [0, 0, (r() - 0.5) * 0.15]));
    const bm = new Mesh(merge(beams), beamMat);
    bm.castShadow = bm.receiveShadow = true;
    this.root.add(bm);
    const spots: Array<[number, number, number, number]> = [];
    let s = 50;
    for (let z = z0 + 1.0; z <= z1 + 0.1; z += 3) for (const sx of [-1, 1]) spots.push([x0 + sx * (width / 2 + 0.15), z, DECK_Y - 0.3 + r() * 0.7, s++]);
    // lone pilings past the end of the pier: classic pelican perches
    const lone: Array<[number, number, number]> = [[x0 - 1.4, z1 + 4.5, DECK_Y + 0.9], [x0 + 1.8, z1 + 7.5, DECK_Y + 0.4], [x0 - 0.2, z1 + 11, DECK_Y + 1.3]];
    for (const [x, z, y] of lone) spots.push([x, z, y, s++]);
    lone.forEach(([x, z, y], i) => {
      this.solid(`piling ${i + 1}`, x - 0.24, -3, z - 0.24, x + 0.24, y, z + 0.24);
      this.places[`piling ${i + 1}`] = new Vector3(x, y, z);
    });
    this.pilingField(spots, 0.21);
    this.perch.set(lone[0][0], lone[0][2], lone[0][1]);
    // A nest of sticks on the deck near the quay end (village v0: one sad nest)
    this.root.add(this.makeNest(new Vector3(x0 + 0.4, DECK_Y + 0.02, z0 + 4)));
  }

  makeNest(at: Vector3): Group {
    const g = new Group();
    const r = this.rnd;
    const twig = new CylinderGeometry(0.012, 0.016, 0.6, 5);
    const N = 140;
    const mat = makePBR(Tex.piling(), { tint: 0xc9b48f, porosity: 0.7 });
    const inst = new InstancedMesh(twig, mat, N);
    const o = new Object3D();
    for (let i = 0; i < N; i++) {
      const a = r() * Math.PI * 2, rad = 0.32 + r() * 0.22, layer = r();
      o.position.set(Math.cos(a) * rad, layer * 0.18, Math.sin(a) * rad);
      o.rotation.set(Math.PI / 2 + (r() - 0.5) * 0.6, 0, a + Math.PI / 2 + (r() - 0.5) * 0.9);
      o.scale.set(1, 0.6 + r() * 0.9, 1);
      o.updateMatrix();
      inst.setMatrixAt(i, o.matrix);
    }
    inst.castShadow = inst.receiveShadow = true;
    g.add(inst);
    g.position.copy(at);
    return g;
  }

  // ------------------------------------------------------------------ boats
  private buildBoats() {
    const specs = [
      { pos: new Vector3(-7, 0, QUAY_Z + 18), yaw: 0.08, len: 9, beam: 3.0, paint: 0x2f5d7c, cabin: 0xe6dcc4 },
      { pos: new Vector3(8, 0, QUAY_Z + 30), yaw: -0.05, len: 7.5, beam: 2.6, paint: 0xa8402f, cabin: 0xe6dcc4 },
      { pos: new Vector3(-16, 0, QUAY_Z + 7), yaw: Math.PI / 2 + 0.1, len: 6, beam: 2.2, paint: 0x4f7a5a, cabin: 0xe6dcc4 },
    ];
    for (const s of specs) {
      const g = new Group();
      const hullG = hull(s.len, s.beam, 1.6, 0.35);
      const paintMat = makePBR(Tex.siding(s.paint), { repeat: [1.6, 2.2], porosity: 0.2, side: DoubleSide, tideBand: false });
      const h = new Mesh(hullG, paintMat);
      h.castShadow = h.receiveShadow = true;
      g.add(h);
      // antifouling red below the waterline
      const bottom = new Mesh(hull(s.len * 0.985, s.beam * 0.985, 1.6, 0.35), makePBR(Tex.siding(0xa8402f), { repeat: [1, 1], tint: 0x6a2a20, porosity: 0.3 }));
      bottom.scale.set(1.004, 0.55, 1.0);
      bottom.position.y = -0.45;
      g.add(bottom);
      // deck, cabin, mast, gunwale rail
      const deckMat = makePBR(Tex.deck(), { porosity: 0.6, puddles: true });
      const deck = new Mesh(box(s.beam * 0.78, 0.06, s.len * 0.78, 1.2), deckMat);
      deck.position.y = 0.45;
      deck.receiveShadow = true;
      g.add(deck);
      const cabinMat = makePBR(Tex.siding(s.cabin), { repeat: [1, 1], porosity: 0.3 });
      const cabin = new Mesh(box(s.beam * 0.55, 1.3, s.len * 0.25, 1.2), cabinMat);
      cabin.position.set(0, 1.1, s.len * 0.08);
      cabin.castShadow = cabin.receiveShadow = true;
      g.add(cabin);
      const roof = new Mesh(box(s.beam * 0.62, 0.08, s.len * 0.3, 1), makePBR(Tex.corrugated(), { metalness: 0.4 }));
      roof.position.set(0, 1.8, s.len * 0.08);
      roof.castShadow = true;
      g.add(roof);
      // cabin windows (glass)
      const glass = this.glassMaterial();
      const win = new Mesh(new BoxGeometry(s.beam * 0.5, 0.35, 0.02), glass);
      win.position.set(0, 1.35, s.len * 0.08 + s.len * 0.125 + 0.011);
      g.add(win);
      const mastMat = makePBR(Tex.piling(), { tint: 0xd8cfc0 });
      const mast = new Mesh(new CylinderGeometry(0.06, 0.08, 5, 8), mastMat);
      mast.position.set(0, 3, -s.len * 0.15);
      mast.castShadow = true;
      g.add(mast);
      const boom = new Mesh(new CylinderGeometry(0.04, 0.05, s.len * 0.45, 8), mastMat);
      boom.rotation.x = Math.PI / 2 - 0.25;
      boom.position.set(0, 2.2, -s.len * 0.32);
      g.add(boom);
      // tyre fenders hanging over the side
      const tyreMat = new MeshStandardNodeMaterial({ color: 0x151515, roughness: 0.85 });
      for (let i = -1; i <= 1; i++) {
        const t = new Mesh(new TorusGeometry(0.22, 0.09, 8, 16), tyreMat);
        t.position.set(s.beam * 0.47, 0.15, i * s.len * 0.22);
        t.rotation.y = Math.PI / 2;
        t.castShadow = true;
        g.add(t);
      }
      g.position.copy(s.pos);
      g.rotation.y = s.yaw;
      this.root.add(g);
      this.boats.push({ group: g, base: s.pos.clone(), phase: this.rnd() * 10, yaw: s.yaw });
      {
        const c = Math.abs(Math.cos(s.yaw)), sn = Math.abs(Math.sin(s.yaw));
        const hx = (s.beam * c + s.len * sn) / 2, hz = (s.len * c + s.beam * sn) / 2;
        this.solid(`boat ${this.boats.length}`, s.pos.x - hx, -1, s.pos.z - hz, s.pos.x + hx, 2.6, s.pos.z + hz);
        this.places[`boat ${this.boats.length}`] = new Vector3(s.pos.x, 2.6, s.pos.z);
      }
      // mooring lines to the pier
      const bow = new Vector3(0, 0.6, s.len * 0.42).applyAxisAngle(new Vector3(0, 1, 0), s.yaw).add(s.pos);
      const cleat = new Vector3(Math.sign(-s.pos.x || 1) * 0 + (s.pos.x < 0 ? -2.1 : 2.1), DECK_Y + 0.1, bow.z);
      if (Math.abs(s.pos.x) < 12) this.addRope(bow, cleat, 0.5, 0.025);
    }
  }

  glassMaterial() {
    const m = new MeshStandardNodeMaterial({ roughness: 0.04, metalness: 0.0 });
    m.colorNode = vec3(0.02, 0.025, 0.03);
    return m;
  }

  // ------------------------------------------------------------------ buildings
  private buildBuildings() {
    const zFront = QUAY_Z - 9; // buildings set back behind a street
    const r = this.rnd;
    const lots = [
      { x: -40, w: 14, d: 10, h: 7, paint: 0xe6dcc4, roof: 'shingles', market: false },
      { x: -22, w: 18, d: 12, h: 8.5, paint: 0x41606f, roof: 'corr', market: true },
      { x: -5, w: 9, d: 9, h: 9.5, paint: 0x934a3d, roof: 'shingles', market: false },
      { x: 7, w: 11, d: 10, h: 7.5, paint: 0x5b7363, roof: 'shingles', market: false },
      { x: 21, w: 15, d: 14, h: 10.5, paint: 0x8a8276, roof: 'corr', market: false },
      { x: 38, w: 12, d: 10, h: 8, paint: 0xe6dcc4, roof: 'shingles', market: false },
    ];
    const glass = this.windowMaterial();
    const winGeo: BufferGeometry[] = [];
    const trimGeo: BufferGeometry[] = [];
    for (const L of lots) {
      const g = new Group();
      const walls = new Mesh(worldUV(new BoxGeometry(L.w, L.h, L.d), 0.4), makePBR(Tex.siding(L.paint), { repeat: [1, 1], porosity: 0.4 }));
      walls.position.set(0, L.h / 2, 0);
      walls.castShadow = walls.receiveShadow = true;
      g.add(walls);
      // pitched roof (gable faces the water)
      const rh = L.w * 0.32;
      const roofMat = L.roof === 'corr' ? makePBR(Tex.corrugated(), { repeat: [0.25, 0.25], metalness: 0.5, porosity: 0.1 }) : makePBR(Tex.shingles(), { repeat: [0.3, 0.3], porosity: 0.4 });
      const slope = Math.hypot(L.w / 2, rh);
      for (const side of [-1, 1]) {
        const p = new Mesh(worldUV(new BoxGeometry(slope + 0.5, 0.15, L.d + 0.8), 1), roofMat);
        p.position.set(side * L.w / 4, L.h + rh / 2, 0);
        p.rotation.z = -side * Math.atan2(rh, L.w / 2);
        p.castShadow = p.receiveShadow = true;
        g.add(p);
      }
      // brick chimney on the ridge side, and a downpipe at the front corner
      if (L.roof === 'shingles') {
        const cx = L.w * 0.22 * (L.x % 2 === 0 ? 1 : -1);
        const ch = new Mesh(worldUV(new BoxGeometry(0.8, rh + 1.6, 0.8), 0.5), makePBR(Tex.stone(), { tint: 0x8a5a48, repeat: [1, 1], porosity: 0.5 }));
        ch.position.set(cx, L.h + (rh + 1.6) / 2 - 0.2, -L.d * 0.15);
        g.add(ch);
        const cap = new Mesh(new BoxGeometry(1.0, 0.15, 1.0), new MeshStandardNodeMaterial({ color: 0x3a3631, roughness: 0.8 }));
        cap.position.set(cx, L.h + rh + 1.45, -L.d * 0.15);
        g.add(cap);
      }
      const pipeMat = new MeshStandardNodeMaterial({ color: 0x4a4d4f, roughness: 0.45, metalness: 0.6 });
      const pipe = new Mesh(new CylinderGeometry(0.07, 0.07, L.h, 8), pipeMat);
      pipe.position.set(L.w / 2 - 0.15, L.h / 2, L.d / 2 + 0.1);
      g.add(pipe);
      const gutter = new Mesh(new CylinderGeometry(0.09, 0.09, L.d + 0.6, 8), pipeMat);
      gutter.rotation.x = Math.PI / 2;
      gutter.position.set(L.w / 2 + 0.1, L.h - 0.05, 0);
      g.add(gutter);
      // gable triangle
      const gable = new Mesh(gableGeo(L.w, rh), walls.material);
      gable.position.set(0, L.h, L.d / 2);
      g.add(gable);
      const gable2 = gable.clone(); gable2.position.z = -L.d / 2; gable2.rotation.y = Math.PI; g.add(gable2);
      // windows on the front: frames + glass + sills
      const floors = Math.max(1, Math.floor((L.h - 1) / 3.2));
      const cols = Math.max(2, Math.floor(L.w / 2.8));
      for (let f = 0; f < floors; f++) for (let c = 0; c < cols; c++) {
        if (L.market && f === 0) continue;
        const x = -L.w / 2 + (c + 0.5) * (L.w / cols) + g.position.x;
        const y = 1.7 + f * 3.2;
        winGeo.push(placed(new PlaneGeometry(1.0, 1.5), [L.x + (c + 0.5) * (L.w / cols) - L.w / 2, y, zFront - 0.0 + 0.01 + L.d / 2 - L.d / 2]));
        trimGeo.push(placed(box(1.25, 0.12, 0.18, 1), [L.x + (c + 0.5) * (L.w / cols) - L.w / 2, y - 0.8, zFront + 0.06]));
        trimGeo.push(placed(box(1.2, 0.1, 0.1, 1), [L.x + (c + 0.5) * (L.w / cols) - L.w / 2, y + 0.8, zFront + 0.03]));
        for (const sx of [-0.55, 0.55]) trimGeo.push(placed(box(0.1, 1.6, 0.1, 1), [L.x + (c + 0.5) * (L.w / cols) - L.w / 2 + sx, y, zFront + 0.03]));
      }
      g.position.set(L.x, QUAY_Y, zFront - L.d / 2);
      this.solid(L.market ? 'fish market' : `house ${L.x}`, L.x - L.w / 2 - 0.3, QUAY_Y, zFront - L.d - 0.4, L.x + L.w / 2 + 0.3, QUAY_Y + L.h + rh, zFront + 0.4);
      this.solids[this.solids.length - 1].roofH = rh;
      this.places[L.market ? 'fish market' : `roof ${L.x}`] = L.market ? new Vector3(L.x, QUAY_Y, zFront + 3) : new Vector3(L.x, QUAY_Y + L.h + rh, zFront - L.d / 2);
      this.root.add(g);
      if (L.market) this.buildMarketFront(L.x, zFront, L.w);
    }
    const wins = new Mesh(merge(winGeo), glass);
    wins.position.y = QUAY_Y;
    this.root.add(wins);
    const trim = new Mesh(merge(trimGeo), makePBR(Tex.siding(0xe6dcc4), { repeat: [1, 1] }));
    trim.position.y = QUAY_Y;
    trim.castShadow = true;
    this.root.add(trim);
  }

  /** Windows: dark glass by day reflecting the sky; some glow warm at night. */
  windowMaterial() {
    const m = new MeshStandardNodeMaterial({ roughness: 0.06, metalness: 0 });
    const night = this.uNight;
    // per-window random: derive from world position on a 1m grid
    const cell = floor(positionWorld.xy.mul(0.7)).add(floor(positionWorld.z));
    const h = h11(cell.x.mul(13.1).add(cell.y.mul(71.7)));
    const lit = smoothstep(0.35, 0.4, h);
    const inner = mix(vec3(1.0, 0.62, 0.3), vec3(1.0, 0.8, 0.55), h11(h.mul(9)));
    m.colorNode = vec3(0.015, 0.018, 0.022);
    m.emissiveNode = inner.mul(lit).mul(night).mul(2.2).add(vec3(0.01, 0.012, 0.014).mul(float(1).sub(night)));
    return m;
  }

  private buildMarketFront(x: number, zFront: number, w: number) {
    // Open front with a striped canvas awning, fish crates on trestle tables and a painted sign.
    const awningTex = (() => {
      const c = document.createElement('canvas'); c.width = 256; c.height = 64;
      const k = c.getContext('2d')!;
      for (let i = 0; i < 16; i++) { k.fillStyle = i % 2 ? '#e9e1cf' : '#2f5d7c'; k.fillRect(i * 16, 0, 16, 64); }
      const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return t;
    })();
    const awnMat = new MeshStandardNodeMaterial({ roughness: 0.85, side: DoubleSide });
    awnMat.colorNode = texture(awningTex, uv().mul(vec3(Math.round(w / 2), 1, 1).xy)).rgb.mul(float(1).sub(uWetness.mul(0.35)));
    const awn = new Mesh(new PlaneGeometry(w - 1, 2.6, 12, 4), awnMat);
    // slight sag
    const p = awn.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, -Math.pow(Math.abs(p.getX(i)) / (w / 2), 2) * 0.05 + Math.sin((p.getY(i) / 2.6 + 0.5) * Math.PI) * 0.12);
    awn.geometry.computeVertexNormals();
    awn.position.set(x, QUAY_Y + 3.6, zFront + 1.2);
    awn.rotation.x = -Math.PI / 2 + 0.38;
    awn.castShadow = awn.receiveShadow = true;
    this.root.add(awn);
    // dark interior opening
    const inner = new Mesh(new PlaneGeometry(w - 2, 3.2), new MeshStandardNodeMaterial({ color: 0x0c0b0a, roughness: 1 }));
    inner.position.set(x, QUAY_Y + 1.6, zFront + 0.02);
    this.root.add(inner);
    // sign board
    const signTex = (() => {
      const c = document.createElement('canvas'); c.width = 1024; c.height = 160;
      const k = c.getContext('2d')!;
      k.fillStyle = '#1d3a4f'; k.fillRect(0, 0, 1024, 160);
      k.strokeStyle = '#e9dcc0'; k.lineWidth = 8; k.strokeRect(12, 12, 1000, 136);
      k.fillStyle = '#efe4c8'; k.font = 'bold 92px Georgia, serif'; k.textAlign = 'center'; k.textBaseline = 'middle';
      let fs = 92; k.font = `bold ${fs}px Georgia, serif`;
      while (k.measureText('HARBOR FISH MARKET').width > 930 && fs > 40) { fs -= 2; k.font = `bold ${fs}px Georgia, serif`; }
      k.fillText('HARBOR FISH MARKET', 512, 84);
      // weathering speckle
      for (let i = 0; i < 2500; i++) { k.fillStyle = `rgba(20,30,35,${Math.random() * 0.25})`; k.fillRect(Math.random() * 1024, Math.random() * 160, 2, 2); }
      const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return t;
    })();
    const sm = new MeshStandardNodeMaterial({ roughness: 0.6 });
    sm.colorNode = texture(signTex).rgb;
    const sign = new Mesh(new BoxGeometry(w * 0.7, w * 0.7 * 160 / 1024, 0.1), sm);
    sign.position.set(x, QUAY_Y + 5.7, zFront + 0.08);
    sign.castShadow = true;
    this.root.add(sign);
    // tables with crates of ice and fish
    const crateMat = makePBR(Tex.deck(), { tint: 0xd9c9a8, porosity: 0.6 });
    const iceMat = new MeshStandardNodeMaterial({ roughness: 0.15, metalness: 0 });
    iceMat.colorNode = vec3(0.78, 0.84, 0.88);
    const fishMat = new MeshStandardNodeMaterial({ roughness: 0.25, metalness: 0.35 });
    fishMat.colorNode = mix(vec3(0.55, 0.6, 0.62), vec3(0.18, 0.22, 0.26), smoothstep(-0.05, 0.05, positionWorld.y.sub(QUAY_Y + 1.06)));
    const crates: BufferGeometry[] = [], ice: BufferGeometry[] = [], fish: BufferGeometry[] = [];
    const r = this.rnd;
    for (let i = 0; i < 5; i++) {
      const cx = x - w / 2 + 2 + i * ((w - 4) / 4);
      crates.push(placed(box(1.6, 0.06, 0.9, 1), [cx, QUAY_Y + 0.9, zFront + 1.2]));
      for (const lx of [-0.7, 0.7]) for (const lz of [-0.35, 0.35]) crates.push(placed(box(0.06, 0.9, 0.06, 1), [cx + lx, QUAY_Y + 0.45, zFront + 1.2 + lz]));
      for (const dx of [-0.4, 0.4]) {
        crates.push(placed(box(0.7, 0.22, 0.6, 1.5), [cx + dx, QUAY_Y + 1.04, zFront + 1.2]));
        ice.push(placed(box(0.62, 0.04, 0.52, 1), [cx + dx, QUAY_Y + 1.13, zFront + 1.2]));
        for (let f = 0; f < 4; f++) {
          const fg = new SphereGeometry(0.06, 10, 6).scale(2.6, 0.55, 0.9);
          fish.push(placed(fg, [cx + dx + (r() - 0.5) * 0.35, QUAY_Y + 1.16, zFront + 1.2 + (f - 1.5) * 0.12], [0, (r() - 0.5) * 0.5, 0]));
        }
      }
    }
    const cm = new Mesh(merge(crates), crateMat); cm.castShadow = cm.receiveShadow = true; this.root.add(cm);
    this.root.add(new Mesh(merge(ice), iceMat));
    const fm = new Mesh(merge(fish), fishMat); fm.castShadow = true; this.root.add(fm);
  }

  // ------------------------------------------------------------------ props
  private buildProps() {
    const r = this.rnd;
    // cast-iron bollards along the quay edge
    const iron = new MeshStandardNodeMaterial({ roughness: 0.45, metalness: 0.8 });
    iron.colorNode = mix(vec3(0.03, 0.03, 0.032), vec3(0.22, 0.1, 0.05), smoothstep(0.3, 0.9, h11(floor(positionWorld.xz.mul(14)).x.add(floor(positionWorld.y.mul(20))))).mul(0.4));
    const bol: BufferGeometry[] = [];
    for (let x = -60; x <= 60; x += 8) {
      if (Math.abs(x) < 3 || Math.abs(x - 24) < 3) continue;
      bol.push(placed(new CylinderGeometry(0.16, 0.2, 0.55, 14), [x, QUAY_Y + 0.27, QUAY_Z - 0.6]));
      bol.push(placed(new SphereGeometry(0.2, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), [x, QUAY_Y + 0.55, QUAY_Z - 0.6]));
    }
    const bm = new Mesh(merge(bol), iron); bm.castShadow = true; this.root.add(bm);
    // stacked crates and lobster traps on the quay and pier
    const crateMat = makePBR(Tex.deck(), { tint: 0xcbb894, porosity: 0.7 });
    const cr: BufferGeometry[] = [];
    const stacks = [[-12, QUAY_Z - 3], [-10.8, QUAY_Z - 3.2], [14, QUAY_Z - 2.5], [1.2, QUAY_Z + 12], [-1.3, QUAY_Z + 25]];
    for (const [x, z] of stacks) {
      const n = 1 + Math.floor(r() * 3);
      const baseY = z > QUAY_Z ? DECK_Y + 0.06 : QUAY_Y;
      for (let i = 0; i < n; i++) cr.push(placed(box(0.8, 0.5, 0.6, 1.5), [x + (r() - 0.5) * 0.1, baseY + 0.25 + i * 0.5, z + (r() - 0.5) * 0.1], [0, (r() - 0.5) * 0.3, 0]));
    }
    const cm = new Mesh(merge(cr), crateMat); cm.castShadow = cm.receiveShadow = true; this.root.add(cm);
    // lobster traps: wire mesh look via alpha-tested grid
    const trapMat = new MeshStandardNodeMaterial({ roughness: 0.6, metalness: 0.2, side: DoubleSide, alphaTest: 0.5 });
    const grid = uv().mul(18).fract();
    trapMat.colorNode = vec3(0.12, 0.2, 0.16);
    trapMat.opacityNode = smoothstep(0.82, 0.9, grid.x).max(smoothstep(0.82, 0.9, grid.y));
    const traps: BufferGeometry[] = [];
    for (let i = 0; i < 5; i++) traps.push(placed(new BoxGeometry(0.9, 0.45, 0.6), [-1.0 + (i % 2) * 0.95, DECK_Y + 0.29 + Math.floor(i / 2) * 0.46, QUAY_Z + 6 + (i % 3) * 0.1]));
    const tm = new Mesh(merge(traps), trapMat); tm.castShadow = true; this.root.add(tm);
    // buoys floating in the harbour
    const buoyMat = new MeshStandardNodeMaterial({ roughness: 0.35 });
    buoyMat.colorNode = mix(vec3(0.75, 0.2, 0.1), vec3(0.85, 0.82, 0.75), smoothstep(0.0, 0.02, sin(positionWorld.y.mul(9))));
    for (const [x, z] of [[-24, QUAY_Z + 26], [14, QUAY_Z + 44], [40, QUAY_Z + 30]]) {
      const b = new Mesh(new SphereGeometry(0.35, 16, 12), buoyMat);
      b.position.set(x, 0.1, z);
      b.castShadow = true;
      this.root.add(b);
      this.boats.push({ group: b as any, base: new Vector3(x, 0, z), phase: r() * 10, yaw: 0 });
    }
  }

  addRope(a: Vector3, b: Vector3, sag: number, radius: number) {
    const curve = new CatmullRomCurve3(ropeCurvePoints(a, b, sag));
    const g = new TubeGeometry(curve, 24, radius, 6, false);
    const m = new MeshStandardNodeMaterial({ roughness: 0.9 });
    // twisted fibre stripes
    m.colorNode = mix(vec3(0.42, 0.36, 0.26), vec3(0.28, 0.23, 0.16), smoothstep(0.3, 0.7, sin(uv().x.mul(a.distanceTo(b) * 60).add(uv().y.mul(18))).mul(0.5).add(0.5))).mul(float(1).sub(uWetness.mul(0.4)));
    const mesh = new Mesh(g, m);
    mesh.castShadow = true;
    this.root.add(mesh);
  }

  // ------------------------------------------------------------------ lamps
  private buildLamps() {
    const postMat = new MeshStandardNodeMaterial({ roughness: 0.4, metalness: 0.85 });
    postMat.colorNode = vec3(0.04, 0.05, 0.05);
    const bulbMat = new MeshStandardNodeMaterial({ roughness: 0.2 });
    bulbMat.colorNode = vec3(0.9, 0.85, 0.7);
    bulbMat.emissiveNode = vec3(1.0, 0.62, 0.28).mul(this.uNight).mul(14);
    const spots = [[-18, QUAY_Z - 2], [-4, QUAY_Z - 2], [12, QUAY_Z - 2], [30, QUAY_Z - 2], [2.0, QUAY_Z + 14], [2.0, QUAY_Z + 30], [2.0, QUAY_Z + 44]];
    let lights = 0;
    for (const [x, z] of spots) {
      const onPier = z > QUAY_Z;
      const by = onPier ? DECK_Y : QUAY_Y;
      const g = new Group();
      const post = new Mesh(new CylinderGeometry(0.06, 0.09, 4, 10), postMat); post.position.y = 2; post.castShadow = true; g.add(post);
      const arm = new Mesh(new CylinderGeometry(0.035, 0.035, 0.7, 8), postMat); arm.rotation.z = Math.PI / 2; arm.position.set(-0.3, 3.9, 0); g.add(arm);
      const shade = new Mesh(new ConeGeometry(0.28, 0.25, 16, 1, true), postMat); shade.position.set(-0.62, 3.85, 0); g.add(shade);
      const bulb = new Mesh(new SphereGeometry(0.09, 12, 8), bulbMat); bulb.position.set(-0.62, 3.72, 0); g.add(bulb);
      g.position.set(x, by, z);
      this.root.add(g);
      let light: PointLight | null = null;
      if (lights < this.preset.maxLampLights) {
        light = new PointLight(0xffa860, 0, 18, 2);
        light.position.set(x - 0.62, by + 3.6, z);
        this.root.add(light);
        lights++;
      }
      this.lamps.push({ pos: new Vector3(x - 0.62, by + 3.7, z), light, bulb });
    }
  }

  // ------------------------------------------------------------------ skyline
  private buildSkyline() {
    // Far shore across the harbour: layered ridges that read through the haze,
    // with a low town along the waterline. Heights come from periodic noise.
    const N = new PNoise(91);
    const layers = [
      { z: 430, h: 34, base: -2, col: [0.10, 0.13, 0.09], freq: 6 },
      { z: 620, h: 70, base: -4, col: [0.12, 0.15, 0.12], freq: 4 },
      { z: 900, h: 120, base: -6, col: [0.15, 0.17, 0.16], freq: 3 },
    ];
    for (const L of layers) {
      const seg = 220, width = 2600;
      const pos: number[] = [], idx: number[] = [];
      for (let i = 0; i <= seg; i++) {
        const u = i / seg;
        const x = (u - 0.5) * width;
        const n = N.fbm(u, L.z / 1000, L.freq, 1, 5) * 0.5 + 0.5;
        const ridge = Math.pow(n, 1.6) * L.h + 6;
        const zj = L.z + N.noise(u * 9, 3, 9, 8) * 30;
        pos.push(x, L.base, zj - 40, x, ridge, zj);
      }
      for (let i = 0; i < seg; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      const g = new BufferGeometry();
      g.setAttribute('position', new Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      const m = new MeshStandardNodeMaterial({ roughness: 1, side: DoubleSide });
      m.colorNode = vec3(...L.col).mul(mix(float(0.75), float(1.1), h11(floor(positionWorld.x.mul(0.08)))));
      const mesh = new Mesh(g, m);
      mesh.userData.noShadow = true;
      this.root.add(mesh);
    }
    // waterfront town on the near ridge
    const r = this.rnd;
    const blocks: BufferGeometry[] = [], roofs: BufferGeometry[] = [];
    for (let i = 0; i < 140; i++) {
      const x = -700 + r() * 1400;
      const w = 6 + r() * 10, d = 6 + r() * 8, h = 5 + Math.pow(r(), 4) * 26;
      const z = 418 + r() * 22;
      blocks.push(placed(new BoxGeometry(w, h, d), [x, h / 2 - 0.5, z]));
      if (h < 14) roofs.push(placed(new ConeGeometry(Math.max(w, d) * 0.62, 3, 4, 1), [x, h + 1.0, z], [0, Math.PI / 4, 0], [w / Math.max(w, d), 1, d / Math.max(w, d)]));
    }
    const town = new Mesh(merge(blocks), this.windowMaterialFar()); town.userData.noShadow = true; this.root.add(town);
    const rm = new MeshStandardNodeMaterial({ roughness: 0.9 });
    rm.colorNode = mix(vec3(0.16, 0.08, 0.06), vec3(0.12, 0.12, 0.13), h11(floor(positionWorld.x.mul(0.1))));
    const rf = new Mesh(merge(roofs), rm); rf.userData.noShadow = true; this.root.add(rf);
  }

  windowMaterialFar() {
    const m = new MeshStandardNodeMaterial({ roughness: 0.8 });
    const cell = floor(positionWorld.mul(vec3(0.5, 0.33, 0.5)));
    const h = h11(cell.x.add(cell.y.mul(31)).add(cell.z.mul(7)));
    m.colorNode = mix(vec3(0.35, 0.33, 0.3), vec3(0.55, 0.5, 0.42), h11(floor(positionWorld.x.mul(0.1)))).mul(0.6);
    m.emissiveNode = vec3(1.0, 0.7, 0.4).mul(smoothstep(0.82, 0.86, h)).mul(this.uNight).mul(1.6);
    return m;
  }

  // ------------------------------------------------------------------ per frame
  update(t: number, heightAt: (x: number, z: number, t: number) => number, night: number) {
    this.uNight.value = night;
    for (const b of this.boats) {
      const y = heightAt(b.base.x, b.base.z, t);
      const fy = heightAt(b.base.x, b.base.z + 2, t), sy = heightAt(b.base.x + 1, b.base.z, t);
      b.group.position.set(b.base.x, y - 0.05, b.base.z);
      b.group.rotation.set((fy - y) * 0.4, b.yaw + Math.sin(t * 0.13 + b.phase) * 0.03, (y - sy) * 0.5 + Math.sin(t * 0.7 + b.phase) * 0.015);
    }
    for (const L of this.lamps) if (L.light) L.light.intensity = night * 22;
  }
}

function gableGeo(w: number, h: number) {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute([-w / 2, 0, 0, w / 2, 0, 0, 0, h, 0], 3));
  g.setAttribute('uv', new Float32BufferAttribute([0, 0, w * 0.4, 0, w * 0.2, h * 0.4], 2));
  g.computeVertexNormals();
  return g;
}
