---
name: procedural-materials
description: Make realistic materials in Three.js TSL without texture downloads (Poly Haven, ambientCG and CDNs are blocked by the proxy), with the TSL gotchas this codebase hit.
---
# Procedural materials (TSL)

The network proxy blocks Poly Haven, ambientCG, jsdelivr and unpkg, so every surface is procedural. If a CC0 asset ever becomes reachable, record it in `public/assets/CREDITS.md`.

## Where things live
- `src/render/texgen.ts`, `src/render/materials.ts` (`makePBR`, `Tex.*` baked canvas textures, `prebake`), `src/render/tslutil.ts` (`h11` hash), `src/render/uniforms.ts` (`uWetness`, `uDaylight`, ...).
- Examples worth copying: soil strata by depth (`src/mole/soil.ts`), running-bond brick (`buildCellar` in `src/mole/moleGame.ts`), corduroy/knit/leather (`src/animals/human.ts`), linen check cloth (`stalls()` in `src/world/oldtown.ts`), velvet sheen fur (`src/animals/mole.ts`).

## Recipe
- Base colour = mix of 2-3 real-world colours driven by `mx_noise_float` at 2-3 scales (shape, grain, grime). Add a pattern (bricks: `floor`/`fract` on `positionWorld`; fabric: `sin` of position at high frequency).
- Vary roughness with the same masks (mortar rougher, pebbles shinier). Use `MeshPhysicalNodeMaterial` for sheen (fur, skin) or clearcoat (leather, apples).
- Darken where things get dirty or wet (bottom edges via `smoothstep` on height, `uWetness`).
- Keep colours realistic and fairly dark; ACES tone mapping and exposure ~0.42 by day brighten them.

## Gotchas
- `atan(y, x)` is a function call, not a method.
- `vec3(...)` and vertex colours are linear; `color(0xhex)` converts from sRGB.
- When a normal map is set, use `normalWorldGeometry` for masks, not `normalWorld`.
- Animate cloth, flags and grass in the vertex shader via `positionNode`.
- Add `// @ts-nocheck` at the top of files heavy in TSL; the typings are stricter than the runtime.
- Additive sprites in the MRT pipeline must write nothing extra: `m.mrtNode = mrt({ normal: vec4(0), velocity: vec4(0), metalrough: vec2(0) })`, or AO draws a dark box around them.
- Share materials and geometries across instances and dispose them in `dispose()`.
