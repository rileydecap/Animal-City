// @ts-nocheck  -- TSL node graphs are untyped-friendly; game logic elsewhere is strictly typed.
// Procedural PBR materials for the harbor. Textures come from texgen bakes;
// wetness, tide line, puddles and night lighting are applied in TSL.
import { MeshStandardNodeMaterial, Color, DoubleSide } from 'three/webgpu';
import {
  texture, uv, float, vec3, mix, smoothstep, positionWorld, clamp, normalMap, color, max,
  mx_noise_float, time, vec2,
} from 'three/tsl';
import {
  PNoise, newBake, finish, worley, hash1, hash2, clamp01, smooth, lerp, hex, mix3, PBRMaps,
} from './texgen';
import { uWetness, uTide, uRain } from './uniforms';

const S = 512;

// ---------------------------------------------------------------- bakes

function bakeDeck(): PBRMaps {
  const N = new PNoise(11), N2 = new PNoise(12);
  const b = newBake(S);
  const planks = 4;
  const silver = hex(0x8d877c), brown = hex(0x6a5038), dark = hex(0x3a3029);
  for (let y = 0; y < S; y++) {
    const v = y / S;
    const pi = Math.floor(v * planks);
    const pv = v * planks - pi; // 0..1 across the plank
    const joint = hash1(pi, 3); // butt joint position
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const seg = u < joint ? 0 : 1;
      const seed = pi * 2 + seg;
      const h = hash2(seed, 7, 9);
      // grain: long stretched noise plus growth rings
      const g = N.fbm(u + h[0], v, 2, 64, 4);
      const rings = Math.sin((pv * 7 + N2.fbm(u + h[1], v, 4, 8, 3) * 3 + h[0] * 10) * Math.PI * 2);
      const grain = 0.5 + 0.5 * (0.6 * g + 0.4 * rings);
      // weathering: silver-grey bleached, with some brown left in protected spots
      const weather = smooth(-0.25, 0.35, N.fbm(u + h[1] * 3, v, 4, 16, 4) + (h[1] - 0.5) * 0.6);
      let c = mix3(brown, silver, weather);
      c = mix3(c, dark, (1 - grain) * 0.35);
      // per-plank tint variation
      const tint = 0.85 + h[0] * 0.25;
      c = [c[0] * tint, c[1] * tint, c[2] * tint];
      // gap between planks and joint gap
      const edge = Math.min(pv, 1 - pv);
      const jd = Math.min(Math.abs(u - joint), Math.abs(u - joint + 1), Math.abs(u - joint - 1));
      const gap = Math.min(smooth(0.0, 0.035, edge), smooth(0.0, 0.004, jd));
      // cracks: thin dark lines along grain
      const crackN = Math.abs(N2.noise(u * 3 + h[0] * 9, v * 220, 3, 220));
      const crack = smooth(0.06, 0.0, crackN) * smooth(0.2, 0.6, N.fbm(u, v + 0.3, 8, 4, 2) + 0.3);
      // nails near plank ends and at joists every 1/4 of u
      let nail = 0;
      for (let k = 0; k < 4; k++) {
        const nu = (k + 0.5) / 4;
        for (const nv of [0.25, 0.75]) {
          const d = Math.hypot((u - nu) * 4 * planks, pv - nv) ;
          nail = Math.max(nail, smooth(0.09, 0.05, d));
        }
      }
      const i = y * S + x;
      const rust = nail > 0 ? hex(0x4a3324) : c;
      c = mix3(c, rust, nail);
      // rust bleed below nails
      b.albedo[i * 3] = c[0] * (1 - crack * 0.6);
      b.albedo[i * 3 + 1] = c[1] * (1 - crack * 0.6);
      b.albedo[i * 3 + 2] = c[2] * (1 - crack * 0.6);
      b.height[i] = gap * (0.6 + 0.4 * grain) - crack * 0.5 - (1 - gap) * 0.6 + nail * 0.1 + Math.pow(1 - edge * 2, 6) * -0.15;
      b.rough[i] = clamp01(0.72 + grain * 0.18 - nail * 0.3);
      b.ao[i] = lerp(0.25, 1, gap) * (1 - crack * 0.5);
    }
  }
  return finish(b, S, 3.5);
}

function bakePiling(): PBRMaps {
  const N = new PNoise(21);
  const b = newBake(S);
  const tar = hex(0x2c241e), worn = hex(0x6f655a), wood = hex(0x5a4330);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S;
    const grain = N.fbm(u, v, 48, 2, 4);
    const wear = smooth(-0.1, 0.4, N.fbm(u, v, 6, 3, 4));
    let c = mix3(tar, wood, wear * 0.7);
    c = mix3(c, worn, smooth(0.2, 0.6, wear) * 0.6);
    const g = 0.85 + grain * 0.25;
    const split = smooth(0.05, 0.0, Math.abs(N.noise(u * 24, v * 2, 24, 2))) * smooth(0.0, 0.5, N.fbm(u, v, 3, 6, 2));
    const i = y * S + x;
    b.albedo[i * 3] = c[0] * g * (1 - split * 0.7);
    b.albedo[i * 3 + 1] = c[1] * g * (1 - split * 0.7);
    b.albedo[i * 3 + 2] = c[2] * g * (1 - split * 0.7);
    b.height[i] = grain * 0.4 - split * 0.8;
    b.rough[i] = 0.62 + wear * 0.25;
    b.ao[i] = 1 - split * 0.6;
  }
  return finish(b, S, 3);
}

/** Barnacles and algae for the band of piling below the high-tide line. */
function bakeBarnacles(): PBRMaps {
  const N = new PNoise(31);
  const b = newBake(S);
  const algae = hex(0x2d3a1f), slime = hex(0x3f4a2a), shell = hex(0x8a8274), shellDark = hex(0x4f4b43);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S;
    const w1 = worley(u, v, 22, 5), w2 = worley(u, v, 41, 6);
    const cone = Math.max(smooth(0.42, 0.1, w1), smooth(0.38, 0.08, w2) * 0.7);
    const hole = smooth(0.1, 0.04, Math.min(w1, w2));
    const n = N.fbm(u, v, 8, 8, 4);
    let c = mix3(algae, slime, 0.5 + n * 0.5);
    c = mix3(c, mix3(shellDark, shell, 0.5 + n), cone * smooth(-0.3, 0.2, n + 0.1));
    c = mix3(c, hex(0x1a1a16), hole * cone);
    const i = y * S + x;
    b.albedo.set(c, i * 3);
    b.height[i] = cone * 0.9 - hole * cone * 0.6 + n * 0.15;
    b.rough[i] = lerp(0.35, 0.7, cone);
    b.ao[i] = lerp(0.6, 1, cone);
  }
  return finish(b, S, 5);
}

function bakeSidingMask() {
  // shared height/AO/rough for clapboard; paint mask per pixel
  const N = new PNoise(41), N2 = new PNoise(42);
  const boards = 8;
  const mask = new Float32Array(S * S), grain = new Float32Array(S * S), lip = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S;
    const bv = v * boards - Math.floor(v * boards);
    const i = y * S + x;
    grain[i] = N.fbm(u, v, 3, 96, 3);
    lip[i] = bv; // 0 at bottom edge of board (shadowed lip), 1 at top
    const patch = N2.fbm(u, v, 3, 3, 4);
    const edgeWear = Math.pow(1 - bv, 6) * 0.5;
    const peel = patch * 0.9 + edgeWear + Math.max(0, -grain[i]) * 0.25;
    mask[i] = smooth(0.42, 0.47, peel); // 1 = bare wood
  }
  return { mask, grain, lip };
}

let sidingShared: ReturnType<typeof bakeSidingMask> | null = null;
function bakeSiding(paint: number): PBRMaps {
  sidingShared ??= bakeSidingMask();
  const { mask, grain, lip } = sidingShared;
  const b = newBake(S);
  const p = hex(paint), bare = hex(0x8a8276);
  for (let i = 0; i < S * S; i++) {
    const dirt = clamp01(0.85 + grain[i] * 0.25 - (1 - lip[i]) * 0.15);
    const c = mix3(p, bare, mask[i]);
    b.albedo[i * 3] = c[0] * dirt; b.albedo[i * 3 + 1] = c[1] * dirt; b.albedo[i * 3 + 2] = c[2] * dirt;
    // clapboard: each board slopes outward toward its bottom edge
    b.height[i] = (1 - lip[i]) * 0.9 + grain[i] * 0.08 - mask[i] * 0.05;
    b.rough[i] = lerp(0.55, 0.85, mask[i]);
    b.ao[i] = lerp(0.45, 1, smooth(0.0, 0.12, lip[i]));
  }
  return finish(b, S, 6);
}

function bakeCorrugated(): PBRMaps {
  const N = new PNoise(51);
  const b = newBake(S);
  const zinc = hex(0x8e9496), rust = hex(0x7a3f1d), rustDark = hex(0x3d2212);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S;
    const wave = Math.sin(u * Math.PI * 2 * 16);
    const r = N.fbm(u, v, 4, 4, 5) + (1 - v) * 0.35 - 0.1; // rust streaks gather at the bottom
    const streak = N.fbm(u, v * 0.2, 32, 1, 3);
    const rustAmt = smooth(0.0, 0.35, r + streak * 0.3);
    let c = mix3(zinc, rust, rustAmt);
    c = mix3(c, rustDark, smooth(0.3, 0.6, r) * 0.6);
    const i = y * S + x;
    b.albedo.set(c, i * 3);
    b.height[i] = wave * 0.5 + N.fbm(u, v, 32, 32, 2) * rustAmt * 0.2;
    b.rough[i] = lerp(0.35, 0.9, rustAmt);
    b.ao[i] = 0.8 + wave * 0.2;
  }
  return finish(b, S, 2.5);
}

function bakeStone(): PBRMaps {
  // Granite quay blocks with mortar, used for the sea wall and street.
  const N = new PNoise(61);
  const b = newBake(S);
  const rows = 4, cols = 3;
  const g1 = hex(0x7d7a74), g2 = hex(0x5e5b57), mortar = hex(0x4a4641);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S;
    const ri = Math.floor(v * rows), rv = v * rows - ri;
    const off = ri % 2 ? 0.5 / cols : 0;
    const uu = (u + off) % 1;
    const ci = Math.floor(uu * cols), cu = uu * cols - ci;
    const h = hash2(ci, ri, 3);
    const edge = Math.min(rv, 1 - rv, cu * rows / cols * 1.0, (1 - cu) * rows / cols);
    const bevel = smooth(0.0, 0.06, edge);
    const n = N.fbm(u, v, 16, 16, 5);
    const speck = N.noise(u * 256, v * 256, 256, 256);
    let c = mix3(g1, g2, h[0]);
    c = mix3(c, hex(0x93908a), smooth(0.2, 0.6, speck) * 0.4);
    c = [c[0] * (0.9 + n * 0.2), c[1] * (0.9 + n * 0.2), c[2] * (0.9 + n * 0.2)];
    c = mix3(mortar, c, bevel);
    const i = y * S + x;
    b.albedo.set(c, i * 3);
    b.height[i] = bevel * (0.7 + n * 0.3) + speck * 0.03;
    b.rough[i] = 0.75 + n * 0.15;
    b.ao[i] = lerp(0.4, 1, bevel);
  }
  return finish(b, S, 4);
}

function bakeShingles(): PBRMaps {
  const N = new PNoise(71);
  const b = newBake(S);
  const rows = 10, cols = 8;
  const base = hex(0x4a4743), alt = hex(0x5b4b40);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S;
    const ri = Math.floor(v * rows), rv = v * rows - ri;
    const off = ri % 2 ? 0.5 / cols : 0;
    const uu = (u + off) % 1, ci = Math.floor(uu * cols), cu = uu * cols - ci;
    const h = hash2(ci, ri, 9);
    const n = N.fbm(u, v, 32, 32, 3);
    let c = mix3(base, alt, h[0] * 0.6);
    const moss = smooth(0.25, 0.55, N.fbm(u, v, 4, 4, 4) + h[1] * 0.2);
    c = mix3(c, hex(0x4d5a2e), moss * 0.5);
    const gap = Math.min(smooth(0, 0.04, Math.min(cu, 1 - cu)), 1);
    const i = y * S + x;
    const shade = 0.8 + rv * 0.25 + n * 0.1;
    b.albedo.set([c[0] * shade * lerp(0.4, 1, gap), c[1] * shade * lerp(0.4, 1, gap), c[2] * shade * lerp(0.4, 1, gap)], i * 3);
    b.height[i] = rv * 0.8 * gap + n * 0.1;
    b.rough[i] = 0.85 - moss * 0.1;
    b.ao[i] = lerp(0.5, 1, smooth(0, 0.15, rv)) * lerp(0.5, 1, gap);
  }
  return finish(b, S, 4);
}


function bakeBrick(): PBRMaps {
  // Old Town brick: running bond, soot and lime bloom, recessed mortar.
  const N = new PNoise(81);
  const b = newBake(S);
  const rows = 16, cols = 4;
  const reds = [hex(0x8c4632), hex(0x7a3c2c), hex(0x9a5a3e), hex(0x6e3a2e), hex(0xa4684a)];
  const mortar = hex(0xa79f92);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S;
    const ri = Math.floor(v * rows), rv = v * rows - ri;
    const off = ri % 2 ? 0.5 / cols : 0;
    const uu = (u + off) % 1, ci = Math.floor(uu * cols), cu = uu * cols - ci;
    const h = hash2(ci, ri, 5);
    // brick aspect: 4 per row, 16 rows -> each brick is 2:1 in uv (u 1/4, v 1/16 => 4:1 scaled by 0.5 in geometry)
    const eu = Math.min(cu, 1 - cu) * 4, ev = Math.min(rv, 1 - rv);
    const edge = Math.min(eu * 0.5, ev);
    const chip = N.noise(u * 64, v * 64, 64, 64) * 0.05;
    const bevel = smooth(0.06, 0.16, edge + chip);
    const n = N.fbm(u, v, 24, 24, 4);
    let c = reds[Math.floor(h[0] * reds.length) % reds.length];
    c = mix3(c, hex(0x3a2a24), smooth(0.55, 0.95, h[1]) * 0.35); // burnt headers
    c = [c[0] * (0.88 + n * 0.24), c[1] * (0.88 + n * 0.24), c[2] * (0.88 + n * 0.24)];
    const bloom = smooth(0.15, 0.6, N.fbm(u, v + 3, 3, 3, 4)) * 0.25; // efflorescence
    c = mix3(c, hex(0xc9c0b0), bloom * smooth(0.2, 0.9, N.noise(u * 32, v * 32, 32, 32) + 0.5));
    c = mix3(mortar, c, bevel);
    const i = y * S + x;
    b.albedo.set(c, i * 3);
    b.height[i] = bevel * (0.75 + n * 0.25) + chip;
    b.rough[i] = 0.82 + n * 0.1;
    b.ao[i] = lerp(0.45, 1, bevel);
  }
  return finish(b, S, 3);
}

function bakeCobble(): PBRMaps {
  // Rounded granite setts in rows, dark joints, worn tops that catch the light.
  const N = new PNoise(83);
  const b = newBake(S);
  const rows = 8, cols = 6;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S;
    const ri = Math.floor(v * rows), rv = v * rows - ri;
    const off = (hash1(ri, 4) * 0.8) / cols;
    const uu = (u + off + 1) % 1, ci = Math.floor(uu * cols), cu = uu * cols - ci;
    const h = hash2(ci, ri, 6);
    const dx = (cu - 0.5) * 2, dy = (rv - 0.5) * 2;
    const r = Math.pow(Math.pow(Math.abs(dx), 3) + Math.pow(Math.abs(dy), 3), 1 / 3);
    const wob = N.noise(u * 48, v * 48, 48, 48) * 0.08;
    const dome = smooth(1.0, 0.72, r + wob);
    const n = N.fbm(u, v, 32, 32, 4);
    let c = mix3(hex(0x6c6a66), hex(0x8a857c), h[0]);
    c = mix3(c, hex(0x5c5048), h[1] * 0.4);
    c = [c[0] * (0.85 + n * 0.3), c[1] * (0.85 + n * 0.3), c[2] * (0.85 + n * 0.3)];
    c = mix3(hex(0x2a2724), c, dome);
    const i = y * S + x;
    b.albedo.set(c, i * 3);
    b.height[i] = dome * (0.6 + 0.4 * Math.sqrt(Math.max(0, 1 - r * r))) + n * 0.05;
    b.rough[i] = lerp(0.95, 0.62, dome) - n * 0.08;
    b.ao[i] = lerp(0.35, 1, dome);
  }
  return finish(b, S, 3.5);
}

// ---------------------------------------------------------------- materials

export interface MatOptions {
  repeat?: [number, number];
  /** How much the surface darkens when wet (porous wood high, metal low). */
  porosity?: number;
  /** Surfaces facing up collect puddles when it rains. */
  puddles?: boolean;
  /** Add an algae and barnacle band below the high tide line. */
  tideBand?: boolean;
  normalScale?: number;
  side?: number;
  metalness?: number;
  tint?: number;
}

let barnacles: PBRMaps | null = null;

export function makePBR(maps: PBRMaps, o: MatOptions = {}): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial();
  const rep = o.repeat ?? [1, 1];
  const tuv = uv().mul(vec2(rep[0], rep[1]));
  const albedo = texture(maps.map, tuv).rgb;
  const rmap = texture(maps.roughnessMap, tuv);
  const ns = o.normalScale ?? 1;
  let col = o.tint !== undefined ? albedo.mul(color(o.tint)) : albedo;
  let rough = rmap.g;
  let nrm = normalMap(texture(maps.normalMap, tuv), vec2(ns, ns));
  let wetLocal = uWetness;

  if (o.tideBand) {
    barnacles ??= bakeBarnacles();
    // World-space band: fully covered below tide + 0.4 m, fading up to +1.2 m.
    const band = smoothstep(uTide.add(1.3), uTide.add(0.35), positionWorld.y);
    const buv = uv().mul(vec2(rep[0], rep[1] * 0.6));
    col = mix(col, texture(barnacles.map, buv).rgb, band);
    rough = mix(rough, texture(barnacles.roughnessMap, buv).g, band);
    nrm = mix(nrm, normalMap(texture(barnacles.normalMap, buv), vec2(1.2, 1.2)), band);
    // always damp in the splash zone
    wetLocal = max(uWetness, smoothstep(uTide.add(2.0), uTide.add(0.6), positionWorld.y));
  }

  const por = float(o.porosity ?? 0.6);
  // Wet surfaces: darker albedo (water fills pores), much glossier.
  let wetRough = mix(rough, float(0.12), wetLocal.mul(0.85));
  let wetCol = col.mul(mix(float(1), float(1).sub(por.mul(0.55)), wetLocal));

  if (o.puddles) {
    // Puddles form in low spots on up-facing surfaces when it rains (height lives in the normal map's .z falloff;
    // a large-scale noise decides where water pools).
    const pool = smoothstep(0.15, 0.45, mx_noise_float(positionWorld.xz.mul(0.35)).mul(0.5).add(0.5)).mul(uWetness);
    // rain ripples on puddles
    const rip = mx_noise_float(vec3(positionWorld.xz.mul(9), time.mul(3.5))).mul(uRain).mul(pool).mul(0.35);
    wetRough = mix(wetRough, float(0.03), pool);
    wetCol = mix(wetCol, wetCol.mul(0.55), pool);
    nrm = mix(nrm, normalMap(texture(maps.normalMap, tuv), vec2(0.05, 0.05)).add(vec3(rip, rip.mul(0.7), 0)).normalize(), pool);
  }

  m.colorNode = wetCol;
  m.roughnessNode = clamp(wetRough, 0.02, 1);
  m.normalNode = nrm;
  m.aoNode = texture(maps.roughnessMap, tuv).r;
  m.metalness = o.metalness ?? 0;
  if (o.side !== undefined) m.side = o.side;
  return m;
}

/** Lazily baked texture sets, shared by every mesh that uses them. */
const cache = new Map<string, PBRMaps>();
function get(name: string, fn: () => PBRMaps) {
  let v = cache.get(name);
  if (!v) { v = fn(); cache.set(name, v); }
  return v;
}

export const Tex = {
  deck: () => get('deck', bakeDeck),
  piling: () => get('piling', bakePiling),
  stone: () => get('stone', bakeStone),
  corrugated: () => get('corr', bakeCorrugated),
  shingles: () => get('shingles', bakeShingles),
  brick: () => get('brick', bakeBrick),
  cobble: () => get('cobble', bakeCobble),
  siding: (paint: number) => get('siding' + paint, () => bakeSiding(paint)),
};

/** Everything a scene needs, baked up front behind the loading screen. */
export async function prebake(progress: (f: number) => void) {
  const jobs: Array<() => unknown> = [
    Tex.deck, Tex.piling, () => (barnacles ??= bakeBarnacles()), Tex.stone, Tex.corrugated, Tex.shingles,
    () => Tex.siding(0x2f5d7c), () => Tex.siding(0xa8402f), () => Tex.siding(0xe6dcc4), () => Tex.siding(0x4f7a5a),
    Tex.brick, Tex.cobble,
  ];
  for (let i = 0; i < jobs.length; i++) {
    jobs[i]();
    progress((i + 1) / jobs.length);
    await new Promise((r) => setTimeout(r, 0));
  }
}

export { DoubleSide, Color };
