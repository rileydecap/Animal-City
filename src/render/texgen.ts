// CPU texture baker. Materials are generated once at load into tileable
// textures (albedo, roughness, normal) so the GPU only does texture reads at
// runtime, which keeps phones fast. All noise is periodic so textures tile.
import {
  DataTexture, RGBAFormat, UnsignedByteType, RepeatWrapping, LinearMipmapLinearFilter,
  LinearFilter, SRGBColorSpace, NoColorSpace, Texture,
} from 'three/webgpu';

// ---------- seeded random ----------
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- periodic gradient noise ----------
export class PNoise {
  private perm: Uint8Array;
  private gx: Float32Array;
  private gy: Float32Array;
  constructor(seed = 1) {
    const r = mulberry32(seed);
    this.perm = new Uint8Array(512);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255];
    this.gx = new Float32Array(256); this.gy = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const a = r() * Math.PI * 2; this.gx[i] = Math.cos(a); this.gy[i] = Math.sin(a); }
  }
  /** Perlin noise in [-1,1] (approx), periodic with integer periods px, py. */
  noise(x: number, y: number, px: number, py: number): number {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const x0 = ((xi % px) + px) % px, y0 = ((yi % py) + py) % py;
    const x1 = (x0 + 1) % px, y1 = (y0 + 1) % py;
    const P = this.perm, gx = this.gx, gy = this.gy;
    const h00 = P[P[x0 & 255] + (y0 & 255)], h10 = P[P[x1 & 255] + (y0 & 255)];
    const h01 = P[P[x0 & 255] + (y1 & 255)], h11 = P[P[x1 & 255] + (y1 & 255)];
    const d00 = gx[h00] * xf + gy[h00] * yf;
    const d10 = gx[h10] * (xf - 1) + gy[h10] * yf;
    const d01 = gx[h01] * xf + gy[h01] * (yf - 1);
    const d11 = gx[h11] * (xf - 1) + gy[h11] * (yf - 1);
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
    const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
    const a = d00 + (d10 - d00) * u, b = d01 + (d11 - d01) * u;
    return (a + (b - a) * v) * 1.41;
  }
  /** fBm over unit square coordinates u,v in [0,1); fx, fy = base frequency (integers). */
  fbm(u: number, v: number, fx: number, fy: number, oct = 5, gain = 0.5): number {
    let s = 0, a = 1, n = 0;
    for (let o = 0; o < oct; o++) {
      s += a * this.noise(u * fx, v * fy, fx, fy);
      n += a; a *= gain; fx *= 2; fy *= 2;
    }
    return s / n;
  }
}

/** Periodic cellular (Worley F1) noise for barnacles, pebbles, rust pits. */
export function worley(u: number, v: number, cells: number, seed: number): number {
  const x = u * cells, y = v * cells;
  const xi = Math.floor(x), yi = Math.floor(y);
  let d = 9;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = (((xi + i) % cells) + cells) % cells, cy = (((yi + j) % cells) + cells) % cells;
    const h = hash2(cx, cy, seed);
    const px = xi + i + h[0], py = yi + j + h[1];
    const dd = (px - x) ** 2 + (py - y) ** 2;
    if (dd < d) d = dd;
  }
  return Math.sqrt(d);
}
export function hash2(x: number, y: number, s: number): [number, number] {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  const a = ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  h = Math.imul(h ^ 0x9e3779b9, 2246822519);
  const b = ((h ^ (h >>> 15)) >>> 0) / 4294967296;
  return [a, b];
}
export function hash1(x: number, s = 0): number { return hash2(x, 17, s)[0]; }

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// ---------- texture sets ----------
export interface PBRMaps { map: Texture; roughnessMap: Texture; normalMap: Texture; aoMap?: Texture }

export interface BakeOut {
  albedo: Float32Array; // rgb linear-ish 0..1 (written as sRGB)
  height: Float32Array;
  rough: Float32Array;
  ao: Float32Array;
}

export function newBake(size: number): BakeOut {
  const n = size * size;
  return { albedo: new Float32Array(n * 3), height: new Float32Array(n), rough: new Float32Array(n), ao: new Float32Array(n).fill(1) };
}

function toTexture(data: Uint8Array, size: number, srgb: boolean): DataTexture {
  const t = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.anisotropy = 8;
  t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
  t.needsUpdate = true;
  return t;
}

/** Turn a bake into GPU textures. Normal is derived from the height field. */
export function finish(b: BakeOut, size: number, normalStrength = 2): PBRMaps {
  const n = size * size;
  const col = new Uint8Array(n * 4), rgh = new Uint8Array(n * 4), nrm = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const ao = b.ao[i];
    col[i * 4] = Math.round(clamp01(b.albedo[i * 3] * ao) * 255);
    col[i * 4 + 1] = Math.round(clamp01(b.albedo[i * 3 + 1] * ao) * 255);
    col[i * 4 + 2] = Math.round(clamp01(b.albedo[i * 3 + 2] * ao) * 255);
    col[i * 4 + 3] = 255;
    // roughnessMap uses G channel; AO in R so the same texture can serve as aoMap.
    rgh[i * 4] = Math.round(clamp01(ao) * 255);
    rgh[i * 4 + 1] = Math.round(clamp01(b.rough[i]) * 255);
    rgh[i * 4 + 2] = 0; rgh[i * 4 + 3] = 255;
  }
  const H = b.height;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const xl = (x - 1 + size) % size, xr = (x + 1) % size, yu = (y - 1 + size) % size, yd = (y + 1) % size;
    const dx = (H[y * size + xr] - H[y * size + xl]) * normalStrength;
    const dy = (H[yd * size + x] - H[yu * size + x]) * normalStrength;
    let nx = -dx, ny = dy, nz = 1; // DataTexture rows run bottom-up, so +y is flipped
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * size + x) * 4;
    nrm[i] = Math.round((nx * 0.5 + 0.5) * 255);
    nrm[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
    nrm[i + 2] = Math.round((nz * 0.5 + 0.5) * 255);
    nrm[i + 3] = 255;
  }
  const rough = toTexture(rgh, size, false);
  return { map: toTexture(col, size, true), roughnessMap: rough, normalMap: toTexture(nrm, size, false), aoMap: rough };
}

export function srgbToLin(c: number) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
export function hex(h: number): [number, number, number] { return [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255]; }
export function mix3(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}
