---
name: graphics-quality-presets
description: Define low/medium/high/ultra graphics presets plus an auto mode that guesses per device and a frame-time governor that steps down, with URL overrides for A/B testing. Use when adding any costly visual feature.
---
# Quality presets and the auto governor

## Preset shape
```ts
export interface Preset {
  name: 'low' | 'medium' | 'high' | 'ultra';
  maxDpr: number; shadowMapSize: number; shadowCascades: number; shadowFar: number;
  furShells: number; waterReflection: number; waterSegments: number;
  bloom: boolean; ao: boolean; ssr: boolean; dof: boolean; motionBlur: boolean; filmGrain: boolean;
  antialias: 'fxaa' | 'smaa' | 'traa'; rainDrops: number; maxLampLights: number;
}
```
Typical values: low (dpr 1, 1024 shadow, 1 cascade, fxaa, no post), medium (dpr 1.5, 2048, 2 cascades, smaa, bloom+grain), high (dpr 2, AO+DoF, 3 cascades), ultra (4096, SSR, motion blur, 4 cascades).

## Auto
```ts
function autoPreset(isWebGPU) {
  if (isMobile()) return isWebGPU ? 'medium' : 'low';   // iPadOS reports Macintosh + touch points
  const cores = navigator.hardwareConcurrency || 4;
  return !isWebGPU ? (cores >= 8 ? 'medium' : 'low') : (cores >= 8 ? 'high' : 'medium');
}
```
## Governor
Count frames each second; if the setting is `auto` and fps < 40 for 3 consecutive seconds, step down one preset. Never step up automatically (oscillation). Show fps + preset in a debug corner.

## Applying a preset live
Cheap at runtime: DPR, shadow map size, post graph rebuild, light pool size. Fixed at build (need reload): shell counts, water grid, particle counts — say so in the settings UI ("applies fully after reload").

## Overrides for testing
`?q=low` forces a preset; `?pp=dof:0,antialias:smaa` patches fields; `?post=0` disables post. Use these in play tests to A/B a single feature.

## Rule for every new feature
Before merging a costly feature, decide its value per preset and add it to the interface. A feature with no preset entry will eventually ship at ultra cost to a phone.

Persist the user's choice in `localStorage` (try/catch: private mode throws).
