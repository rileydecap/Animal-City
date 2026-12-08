// Paints a feather atlas on a canvas: primary, secondary and covert feathers,
// each with a rachis (shaft), barbs, vane splits and a soft alpha edge.
// Colour is greyscale; tints are applied per feather in the shader.
import { CanvasTexture, SRGBColorSpace, LinearMipmapLinearFilter, LinearFilter } from 'three/webgpu';
import { mulberry32 } from '../../render/texgen';

export const ATLAS_COLS = 4; // primary, secondary, covert, body/tail

const W = 128, H = 512;

let shared: CanvasTexture | null = null;
/** One shared atlas for every pelican (the player and crew). */
export function makeFeatherAtlas(): CanvasTexture {
  return (shared ??= bakeFeatherAtlas());
}
function bakeFeatherAtlas(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = W * ATLAS_COLS; c.height = H;
  const k = c.getContext('2d')!;
  k.clearRect(0, 0, c.width, c.height);
  const kinds = [
    { tipRound: 0.35, widthIn: 0.36, widthOut: 0.3, asym: 0.55, emarg: 0.45, barbAng: 0.42, len: 0.98, splits: 6 },  // primary
    { tipRound: 0.9, widthIn: 0.45, widthOut: 0.45, asym: 0.15, emarg: 0, barbAng: 0.5, len: 0.96, splits: 4 },      // secondary
    { tipRound: 1.0, widthIn: 0.46, widthOut: 0.46, asym: 0.05, emarg: 0, barbAng: 0.6, len: 0.9, splits: 2 },        // covert
    { tipRound: 0.8, widthIn: 0.42, widthOut: 0.42, asym: 0.08, emarg: 0, barbAng: 0.55, len: 0.94, splits: 3 },      // tail
  ];
  kinds.forEach((f, idx) => paintFeather(k, idx * W, f, 1000 + idx));
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.generateMipmaps = true;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.anisotropy = 8;
  return t;
}

interface FeatherShape { tipRound: number; widthIn: number; widthOut: number; asym: number; emarg: number; barbAng: number; len: number; splits: number }

function paintFeather(k: CanvasRenderingContext2D, x0: number, f: FeatherShape, seed: number) {
  const r = mulberry32(seed);
  const cx = x0 + W * 0.5;
  // Feather runs from base (y = H) to tip (y = H*(1-len)). Half-widths as a function of t (0 base -> 1 tip).
  const halfW = (t: number, side: number) => {
    const w = side < 0 ? f.widthIn : f.widthOut * (1 - f.asym * 0.6);
    const body = Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.5);
    const tip = t > 0.7 ? Math.pow(Math.max(0, 1 - (t - 0.7) / 0.3), f.tipRound * 0.8 + 0.2) : 1;
    // emargination: the outer vane narrows sharply toward the tip on primaries
    const em = side > 0 && f.emarg > 0 && t > 0.55 ? 1 - f.emarg * Math.min(1, (t - 0.55) / 0.15) : 1;
    return W * w * body * tip * em * (t < 0.08 ? t / 0.08 : 1);
  };
  const tipY = H * (1 - f.len);
  const yAt = (t: number) => H - t * (H - tipY);
  // vane fill with soft edges: many barbs drawn as thin angled strokes
  const splitsAt = Array.from({ length: f.splits }, () => [0.25 + r() * 0.65, r() < 0.5 ? -1 : 1, 0.01 + r() * 0.02]);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < 900; i++) {
      const t = 0.03 + (i / 900) * 0.97;
      for (const side of [-1, 1]) {
        // splits: small gaps where barbs separate
        let gap = false;
        for (const [st, ss, sw] of splitsAt) if (ss === side && Math.abs(t - st) < sw) gap = true;
        if (gap) continue;
        const hw = halfW(t, side);
        if (hw < 0.5) continue;
        const y = yAt(t);
        const ang = f.barbAng + (r() - 0.5) * 0.05;
        const bx = cx + side * hw;
        const by = y - hw * ang * 1.2; // barbs angle toward the tip
        const lum = 150 + r() * 70 - t * 20 - (pass ? 0 : 30);
        const a = pass ? 0.55 : 0.9;
        k.strokeStyle = `rgba(${lum},${lum},${lum},${a})`;
        k.lineWidth = pass ? 0.6 : 1.2;
        k.beginPath();
        k.moveTo(cx + side * 1.5, y);
        k.quadraticCurveTo(cx + side * hw * 0.6, y - hw * ang * 0.4, bx, by);
        k.stroke();
      }
    }
  }
  // downy base: fluffy, lighter, sparser
  for (let i = 0; i < 260; i++) {
    const t = r() * 0.16;
    const y = yAt(t);
    const side = r() < 0.5 ? -1 : 1;
    const len = W * (0.15 + r() * 0.3);
    k.strokeStyle = `rgba(225,222,215,${0.25 + r() * 0.3})`;
    k.lineWidth = 0.8;
    k.beginPath();
    k.moveTo(cx, y);
    k.quadraticCurveTo(cx + side * len * 0.5, y - r() * 20, cx + side * len, y - 10 - r() * 30);
    k.stroke();
  }
  // rachis: pale shaft, tapering
  k.lineCap = 'round';
  for (let i = 0; i < 40; i++) {
    const t0 = i / 40, t1 = (i + 1) / 40;
    k.strokeStyle = `rgb(${220 - t0 * 40},${214 - t0 * 40},${200 - t0 * 40})`;
    k.lineWidth = 4.2 * (1 - t0 * 0.85);
    k.beginPath();
    k.moveTo(cx, yAt(t0)); k.lineTo(cx, yAt(t1));
    k.stroke();
  }
}
