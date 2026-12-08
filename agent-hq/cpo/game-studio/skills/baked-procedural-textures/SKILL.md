---
name: baked-procedural-textures
description: Generate tileable PBR texture sets (albedo, roughness, normal, AO) on the CPU at load time with seeded periodic noise and Worley cells, so phones pay only a texture read at runtime.
---
# Baked procedural textures

Live TSL noise is flexible but costs ALU every pixel every frame. For surfaces that cover the screen (planks, walls, roofs, ground) bake once at load into `DataTexture`s.

## Building blocks
- **Seeded RNG** (`mulberry32(seed)`) so every load is identical and screenshots compare.
- **Periodic Perlin** `noise(x, y, px, py)` that wraps at integer periods → seamless tiling. `fbm(u, v, px, py, octaves)` doubles the period per octave.
- **Worley/cellular** `worley(u, v, cells, seed)` with wrapped cell lookups → stones, barnacles, cobbles, scales.
- Helpers: `smooth(a,b,x)`, `mix3`, `hex(0x...)` → linear RGB array.

## Bake layout
```ts
const S = 512; // 256 on low preset
const b = { albedo: new Float32Array(S*S*3), height: new Float32Array(S*S), rough: new Float32Array(S*S), ao: new Float32Array(S*S) };
for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = x/S, v = y/S; /* layers */ }
return finish(b, S, normalStrength);
```
`finish()`:
- Normal from height with central differences that **wrap** at edges (`(x+1)%S`), strength per material (planks 3.5, barnacles 5).
- Pack into `DataTexture(Uint8Array RGBA)`: albedo with `SRGBColorSpace` (convert linear→sRGB when packing), normal/rough/AO with `NoColorSpace`; `RepeatWrapping`, `LinearMipmapLinearFilter`, `generateMipmaps = true`, anisotropy 8.
- Pack roughness + AO + height into one texture's channels to save samplers.

## Example layers (weathered planks)
grain = fbm stretched along the board; gaps between boards = thin dark lines with height −0.6; cracks = thresholded thin noise; nails = small discs with rust bleed below; edge wear = brighter, rougher near board edges; AO darkens gaps.

## Load-time UX
Bake behind the loading screen with a progress callback, yielding every texture (`await tick()`), and in-world loading notes. Total bake on an iPhone should be < 1.5 s at medium; measure with `performance.now()`.

## Mapping onto geometry
Use world-space UVs (see `procedural-props-geometry` `worldUV`) so texel density is constant in metres across every prop. For round things (pilings) set u around in whole repeats so the seam tiles.

## Combine with TSL
Use the baked set as the base, then add cheap live layers in TSL: large-scale tint noise (breaks tiling), wetness, height-based grime, per-instance hue.
