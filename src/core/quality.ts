// Graphics presets. "auto" picks one from the device, then the frame-time
// governor in main.ts can step it down if the device cannot hold the target.

export type PresetName = 'low' | 'medium' | 'high' | 'ultra';
export type QualitySetting = PresetName | 'auto';

export interface Preset {
  name: PresetName;
  /** Cap on devicePixelRatio. */
  maxDpr: number;
  /** Render scale applied on top of the DPR cap (TRAA/FSR style upscale is not used yet). */
  shadowMapSize: number;
  shadowCascades: number;
  shadowFar: number;
  /** Number of shell layers on the pelican's body plumage. */
  featherShells: number;
  /** Planar reflections on the water (0 = off, otherwise resolution scale). */
  waterReflection: number;
  waterSegments: number;
  bloom: boolean;
  ao: boolean;
  ssr: boolean;
  dof: boolean;
  motionBlur: boolean;
  filmGrain: boolean;
  antialias: 'fxaa' | 'smaa' | 'traa';
  rainDrops: number;
  maxLampLights: number;
}

export const PRESETS: Record<PresetName, Preset> = {
  low: {
    name: 'low', maxDpr: 1, shadowMapSize: 1024, shadowCascades: 1, shadowFar: 60,
    featherShells: 4, waterReflection: 0, waterSegments: 96,
    bloom: false, ao: false, ssr: false, dof: false, motionBlur: false, filmGrain: false,
    antialias: 'fxaa', rainDrops: 1500, maxLampLights: 0,
  },
  medium: {
    name: 'medium', maxDpr: 1.5, shadowMapSize: 2048, shadowCascades: 2, shadowFar: 90,
    featherShells: 12, waterReflection: 0, waterSegments: 160, // no planar reflector on phones: it re-renders the scene and both shadow cascades
    bloom: true, ao: false, ssr: false, dof: false, motionBlur: false, filmGrain: true,
    antialias: 'smaa', rainDrops: 3500, maxLampLights: 2,
  },
  high: {
    name: 'high', maxDpr: 2, shadowMapSize: 2048, shadowCascades: 3, shadowFar: 140,
    featherShells: 14, waterReflection: 0.5, waterSegments: 256,
    bloom: true, ao: true, ssr: false, dof: true, motionBlur: false, filmGrain: true,
    antialias: 'smaa', rainDrops: 6000, maxLampLights: 4,
  },
  ultra: {
    name: 'ultra', maxDpr: 2, shadowMapSize: 4096, shadowCascades: 4, shadowFar: 200,
    featherShells: 22, waterReflection: 1, waterSegments: 384,
    bloom: true, ao: true, ssr: true, dof: true, motionBlur: true, filmGrain: true,
    antialias: 'smaa', rainDrops: 10000, maxLampLights: 6,
  },
};

export const ORDER: PresetName[] = ['low', 'medium', 'high', 'ultra'];

export function isMobile(): boolean {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod|Android/i.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(ua));
}

/** Best guess before the first frame. Phones start on medium, desktops on high. */
export function autoPreset(isWebGPU: boolean): PresetName {
  const url = new URLSearchParams(location.search).get('q');
  if (url && url in PRESETS) return url as PresetName;
  if (isMobile()) return isWebGPU ? 'medium' : 'low';
  const cores = navigator.hardwareConcurrency || 4;
  if (!isWebGPU) return cores >= 8 ? 'medium' : 'low';
  return cores >= 8 ? 'high' : 'medium';
}

const KEY = 'animalcity.quality';
export function loadQualitySetting(): QualitySetting {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'auto' || (v && v in PRESETS)) return v as QualitySetting;
  } catch { /* storage blocked */ }
  return 'auto';
}
export function saveQualitySetting(q: QualitySetting) {
  try { localStorage.setItem(KEY, q); } catch { /* storage blocked */ }
}

/** Debug: `?pp=dof:0,antialias:smaa` overrides preset fields (for A/B checks). */
export function applyDebugOverrides(p: Preset): Preset {
  const raw = new URLSearchParams(location.search).get('pp');
  if (!raw) return p;
  const o: any = { ...p };
  for (const kv of raw.split(',')) {
    const [k, v] = kv.split(':');
    if (!(k in o)) continue;
    o[k] = typeof o[k] === 'boolean' ? v === '1' || v === 'true' : typeof o[k] === 'number' ? Number(v) : v;
  }
  return o as Preset;
}
