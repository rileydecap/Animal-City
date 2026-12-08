// @ts-nocheck -- TSL node typings are stricter than the runtime here
// The ground under Old Town as a signed-distance field: positive = solid soil,
// negative = open tunnel. Stored in chunks of N³ cells (1.28 m); carving a sphere
// lowers the field and re-meshes the touched chunks with surface nets, so tunnels
// are smooth caves with no seams. Strata and stones are shaded by depth in TSL.
import { BufferGeometry, Float32BufferAttribute, Mesh, MeshStandardNodeMaterial, Group, Vector3, Uint32BufferAttribute, DoubleSide } from 'three/webgpu';
import { positionWorld, mx_noise_float, mix, color, smoothstep, float, vec3, uniform, normalWorldGeometry, abs } from 'three/tsl';

export const N = 16;            // cells per chunk side
export const VOX = 0.08;        // metres per cell
const S = N + 2;                // samples per side: -1 .. N
const SOLID = 1;
const POS_CAP = 0.12;      // field values above this are stored as plain solid

// cheap 3D value noise for organic tunnel walls (JS side)
function hash(x: number, y: number, z: number) { let h = (x * 374761393 + y * 668265263 + z * 1274126177) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
export function vnoise(x: number, y: number, z: number) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(l(l(hash(xi, yi, zi), hash(xi + 1, yi, zi), u), l(hash(xi, yi + 1, zi), hash(xi + 1, yi + 1, zi), u), v),
    l(l(hash(xi, yi, zi + 1), hash(xi + 1, yi, zi + 1), u), l(hash(xi, yi + 1, zi + 1), hash(xi + 1, yi + 1, zi + 1), u), v), w);
}

class Chunk {
  readonly f = new Float32Array(S * S * S).fill(SOLID);
  mesh: Mesh | null = null;
  /** Cached save string, cleared on every change. */
  enc: string | null = null;
  constructor(readonly cx: number, readonly cy: number, readonly cz: number) {}
}

export class Soil {
  readonly root = new Group();
  private chunks = new Map<string, Chunk>();
  private dirty = new Set<Chunk>();
  private lastFlush = 0;
  readonly material: MeshStandardNodeMaterial;
  /** 0..1: how strongly the Sense glow tints the walls. */
  readonly uSense = uniform(0);
  readonly uLight = uniform(new Vector3());

  constructor(private groundY: number) {
    const m = new MeshStandardNodeMaterial({ roughness: 0.95, side: DoubleSide });
    const p = positionWorld;
    const depth = float(groundY).sub(p.y);
    const n1 = mx_noise_float(p.mul(3.1)).mul(0.5).add(0.5);
    const n2 = mx_noise_float(p.mul(17)).mul(0.5).add(0.5);
    const crumbs = mx_noise_float(p.mul(60)).mul(0.5).add(0.5);
    // strata: dark topsoil -> brown loam -> orange-grey clay -> grey gravel, with wavy boundaries
    const wav = n1.mul(0.35);
    const top = color(0x2a1d14), loam = color(0x4a3221), clay = color(0x7a5236), clay2 = color(0x6d6458), gravel = color(0x585450);
    let c = mix(top, loam, smoothstep(0.35, 0.7, depth.add(wav)));
    c = mix(c, clay, smoothstep(1.6, 2.2, depth.add(wav.mul(2))));
    c = mix(c, clay2, smoothstep(3.2, 3.8, depth.add(wav.mul(2))).mul(n2.mul(0.6).add(0.2)));
    c = mix(c, gravel, smoothstep(5.0, 6.0, depth.add(wav.mul(3))));
    // pebbles: bright speckles where coarse noise peaks
    const peb = smoothstep(0.78, 0.82, mx_noise_float(p.mul(9)).mul(0.5).add(0.5));
    c = mix(c, color(0x8d8578), peb.mul(0.8));
    c = c.mul(crumbs.mul(0.35).add(0.75)).mul(n2.mul(0.2).add(0.9));
    m.colorNode = c;
    m.roughnessNode = float(0.9).sub(peb.mul(0.25));
    // a faint warm sense-tint on the walls when sensing
    m.emissiveNode = vec3(0.25, 0.12, 0.05).mul(this.uSense).mul(abs(normalWorldGeometry.y).oneMinus().mul(0.4).add(0.1));
    m.envMapIntensity = 0.12;
    this.material = m;
  }

  private key(cx: number, cy: number, cz: number) { return `${cx},${cy},${cz}`; }
  private chunk(cx: number, cy: number, cz: number, make: boolean) {
    const k = this.key(cx, cy, cz);
    let c = this.chunks.get(k);
    if (!c && make) { c = new Chunk(cx, cy, cz); this.chunks.set(k, c); }
    return c;
  }

  /** Field value at a world point (trilinear in the owning chunk; solid if never touched). */
  sample(p: Vector3): number {
    const gx = p.x / VOX, gy = p.y / VOX, gz = p.z / VOX;
    const x0 = Math.floor(gx), y0 = Math.floor(gy), z0 = Math.floor(gz);
    const fx = gx - x0, fy = gy - y0, fz = gz - z0;
    const at = (x: number, y: number, z: number) => {
      const cx = Math.floor(x / N), cy = Math.floor(y / N), cz = Math.floor(z / N);
      const c = this.chunk(cx, cy, cz, false);
      if (!c) return SOLID;
      const lx = x - cx * N + 1, ly = y - cy * N + 1, lz = z - cz * N + 1;
      return c.f[(lz * S + ly) * S + lx];
    };
    const l = (a: number, b: number, t: number) => a + (b - a) * t;
    return l(l(l(at(x0, y0, z0), at(x0 + 1, y0, z0), fx), l(at(x0, y0 + 1, z0), at(x0 + 1, y0 + 1, z0), fx), fy),
      l(l(at(x0, y0, z0 + 1), at(x0 + 1, y0, z0 + 1), fx), l(at(x0, y0 + 1, z0 + 1), at(x0 + 1, y0 + 1, z0 + 1), fx), fy), fz);
  }

  /** Open a sphere of tunnel. Returns how much soil was removed (0 = it was already open). */
  carve(c: Vector3, r: number, rough = 0.12): number {
    return this.carveShape(c, c, r, rough);
  }

  /** Open a capsule from a to b (a smooth run with no ribs between steps). */
  carveCapsule(a: Vector3, b: Vector3, r: number, rough = 0.12): number {
    return this.carveShape(a, b, r, rough);
  }

  private carveShape(a: Vector3, b: Vector3, r: number, rough: number): number {
    const pad = r * (1 + rough) + VOX * 2;
    const lo = new Vector3(Math.min(a.x, b.x) - pad, Math.min(a.y, b.y) - pad, Math.min(a.z, b.z) - pad).divideScalar(VOX).floor();
    const hi = new Vector3(Math.max(a.x, b.x) + pad, Math.max(a.y, b.y) + pad, Math.max(a.z, b.z) + pad).divideScalar(VOX).ceil();
    const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z, ab2 = abx * abx + aby * aby + abz * abz;
    let removed = 0;
    for (let cz = Math.floor((lo.z - 1) / N); cz <= Math.floor((hi.z + 1) / N); cz++)
      for (let cy = Math.floor((lo.y - 1) / N); cy <= Math.floor((hi.y + 1) / N); cy++)
        for (let cx = Math.floor((lo.x - 1) / N); cx <= Math.floor((hi.x + 1) / N); cx++) {
          let ch = this.chunk(cx, cy, cz, false);
          let touched = false;
          for (let lz = 0; lz < S; lz++) {
            const gz = cz * N + lz - 1; if (gz < lo.z || gz > hi.z) continue;
            for (let ly = 0; ly < S; ly++) {
              const gy = cy * N + ly - 1; if (gy < lo.y || gy > hi.y) continue;
              for (let lx = 0; lx < S; lx++) {
                const gx = cx * N + lx - 1; if (gx < lo.x || gx > hi.x) continue;
                const px = gx * VOX, py = gy * VOX, pz = gz * VOX;
                let t = ab2 > 0 ? ((px - a.x) * abx + (py - a.y) * aby + (pz - a.z) * abz) / ab2 : 0;
                t = t < 0 ? 0 : t > 1 ? 1 : t;
                const d = Math.hypot(px - a.x - abx * t, py - a.y - aby * t, pz - a.z - abz * t) - r * (1 + (vnoise(px * 9, py * 9, pz * 9) - 0.5) * 2 * rough);
                // far outside the wall the value doesn't change the mesh: leave it solid so saves stay small
                if (d >= POS_CAP) continue;
                ch ??= this.chunk(cx, cy, cz, true)!;
                const i = (lz * S + ly) * S + lx, old = ch.f[i];
                if (d < old - 0.002) {
                  if (lx >= 1 && lx <= N && ly >= 1 && ly <= N && lz >= 1 && lz <= N && old >= 0 && d < 0) removed++;
                  ch.f[i] = Math.max(d, -0.5);
                  touched = true;
                }
              }
            }
          }
          if (touched && ch) { ch.enc = null; this.dirty.add(ch); }
        }
    return removed;
  }

  /** Re-mesh dirty chunks. Throttled to ~20 Hz while digging; force for loads. */
  flush(force = false) {
    if (!this.dirty.size) return;
    const now = performance.now();
    if (!force && now - this.lastFlush < 50) return;
    this.lastFlush = now;
    for (const ch of this.dirty) this.mesh(ch);
    this.dirty.clear();
  }

  private mesh(ch: Chunk) {
    const f = ch.f;
    const idx = (x: number, y: number, z: number) => (z * S + y) * S + x;
    // one vertex per cell (cells -1..N-1 in local terms = sample index 0..N) with a sign change
    const C = S - 1; // cells per side in the sample grid
    const vert = new Int32Array(C * C * C).fill(-1);
    const pos: number[] = [], nor: number[] = [];
    const ox = ch.cx * N - 1, oy = ch.cy * N - 1, oz = ch.cz * N - 1; // global index of sample 0
    const corner = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
    const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    const v = new Float32Array(8);
    for (let z = 0; z < C; z++) for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) {
      let mask = 0;
      for (let k = 0; k < 8; k++) { const [a, b, c] = corner[k]; v[k] = f[idx(x + a, y + b, z + c)]; if (v[k] < 0) mask |= 1 << k; }
      if (mask === 0 || mask === 255) continue;
      let sx = 0, sy = 0, sz = 0, n = 0;
      for (const [a, b] of edges) {
        if ((v[a] < 0) === (v[b] < 0)) continue;
        const t = v[a] / (v[a] - v[b]);
        const A = corner[a], B = corner[b];
        sx += A[0] + (B[0] - A[0]) * t; sy += A[1] + (B[1] - A[1]) * t; sz += A[2] + (B[2] - A[2]) * t; n++;
      }
      vert[(z * C + y) * C + x] = pos.length / 3;
      pos.push((ox + x + sx / n) * VOX, (oy + y + sy / n) * VOX, (oz + z + sz / n) * VOX);
      // gradient from the cell corners: points into the solid; the wall faces the other way
      const gx = (v[1] + v[3] + v[5] + v[7]) - (v[0] + v[2] + v[4] + v[6]);
      const gy = (v[2] + v[3] + v[6] + v[7]) - (v[0] + v[1] + v[4] + v[5]);
      const gz = (v[4] + v[5] + v[6] + v[7]) - (v[0] + v[1] + v[2] + v[3]);
      const gl = Math.hypot(gx, gy, gz) || 1;
      nor.push(-gx / gl, -gy / gl, -gz / gl);
    }
    // quads: for each owned edge (sample index 1..N along the two other axes) with a sign change
    const tri: number[] = [];
    const cell = (x: number, y: number, z: number) => (x < 0 || y < 0 || z < 0 || x >= C || y >= C || z >= C ? -1 : vert[(z * C + y) * C + x]);
    const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
      if (a < 0 || b < 0 || c < 0 || d < 0) return;
      if (flip) tri.push(a, b, c, a, c, d); else tri.push(a, c, b, a, d, c);
    };
    for (let z = 1; z <= N; z++) for (let y = 1; y <= N; y++) for (let x = 1; x <= N; x++) {
      const v0 = f[idx(x, y, z)];
      if (x < S - 1) { const v1 = f[idx(x + 1, y, z)]; if ((v0 < 0) !== (v1 < 0)) quad(cell(x, y - 1, z - 1), cell(x, y, z - 1), cell(x, y, z), cell(x, y - 1, z), v0 < 0); }
      if (y < S - 1) { const v1 = f[idx(x, y + 1, z)]; if ((v0 < 0) !== (v1 < 0)) quad(cell(x - 1, y, z - 1), cell(x - 1, y, z), cell(x, y, z), cell(x, y, z - 1), v0 < 0); }
      if (z < S - 1) { const v1 = f[idx(x, y, z + 1)]; if ((v0 < 0) !== (v1 < 0)) quad(cell(x - 1, y - 1, z), cell(x, y - 1, z), cell(x, y, z), cell(x - 1, y, z), v0 < 0); }
    }
    if (ch.mesh) { ch.mesh.geometry.dispose(); this.root.remove(ch.mesh); ch.mesh = null; }
    if (!tri.length) return;
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
    g.setIndex(new Uint32BufferAttribute(tri, 1));
    g.computeBoundingSphere();
    const m = new Mesh(g, this.material);
    m.receiveShadow = true;
    m.castShadow = false;
    ch.mesh = m;
    this.root.add(m);
  }

  /** Is this point open (inside a tunnel)? */
  open(p: Vector3, margin = 0) { return this.sample(p) < -margin; }

  /** Serialise the carved field compactly: only chunks that exist, values quantised to bytes,
   *  runs of untouched soil (255) run-length coded as 255, count-1 (count up to 256). */
  save(): string[] {
    const out: string[] = [];
    for (const ch of this.chunks.values()) {
      if (ch.enc) { out.push(ch.enc); continue; }
      const b: number[] = [];
      let any = false;
      for (let i = 0; i < ch.f.length; ) {
        const q = Math.round((Math.max(-0.5, Math.min(0.5, ch.f[i])) + 0.5) * 255);
        if (q < 255) { b.push(Math.min(254, q)); any = true; i++; continue; }
        let n = 1;
        while (n < 256 && i + n < ch.f.length && Math.round((Math.max(-0.5, Math.min(0.5, ch.f[i + n])) + 0.5) * 255) >= 255) n++;
        b.push(255, n - 1);
        i += n;
      }
      if (!any) continue;
      let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
      ch.enc = `${ch.cx},${ch.cy},${ch.cz}:r${btoa(s)}`;
      out.push(ch.enc);
    }
    return out;
  }

  load(data: string[]) {
    for (const ch of this.chunks.values()) if (ch.mesh) { ch.mesh.geometry.dispose(); this.root.remove(ch.mesh); }
    this.chunks.clear();
    this.dirty.clear();
    for (const row of data ?? []) {
      // one bad row (hand-edited or truncated save) must not lose the rest of the tunnels
      try {
      const [k, enc] = row.split(':');
      const [cx, cy, cz] = k.split(',').map(Number);
      if (![cx, cy, cz].every(Number.isFinite) || !enc) continue;
      const ch = this.chunk(cx, cy, cz, true)!;
      const rle = enc.startsWith('r'), s = atob(rle ? enc.slice(1) : enc);
      const put = (i: number, c: number) => { const q = c / 255 - 0.5; ch.f[i] = q >= 0.499 ? SOLID : q; };
      if (!rle) { for (let i = 0; i < ch.f.length && i < s.length; i++) put(i, s.charCodeAt(i)); }
      else {
        let i = 0;
        for (let p = 0; p < s.length && i < ch.f.length; p++) {
          const c = s.charCodeAt(p);
          if (c === 255) { const n = s.charCodeAt(++p) + 1; for (let r = 0; r < n && i < ch.f.length; r++) ch.f[i++] = SOLID; }
          else put(i++, c);
        }
      }
      this.dirty.add(ch);
      } catch (e) { console.warn('skipped a bad tunnel row', e); }
    }
    this.flush(true);
  }

  dispose() {
    for (const ch of this.chunks.values()) if (ch.mesh) ch.mesh.geometry.dispose();
    this.chunks.clear();
    this.dirty.clear();
    this.root.clear();
    this.material.dispose();
  }
}
