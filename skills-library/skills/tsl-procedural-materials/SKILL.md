---
name: tsl-procedural-materials
description: Write realistic procedural PBR materials in Three.js TSL with no texture downloads - layered noise, patterns (brick, planks, fabric, strata), wear and grime masks, wetness, sheen fur and clearcoat - plus the TSL gotchas that cost hours.
---
# Procedural materials in TSL

When downloads are blocked or you want infinite variation, every surface can be generated. Rule: **reference a real photo in your head first** (what colour is wet slate? where does grime collect?) and build the layers that photo shows.

## Recipe: base → pattern → wear → grime → wet
```ts
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { positionWorld, mx_noise_float, mix, color, smoothstep, float, floor, fract, vec2, abs } from 'three/tsl';
const p = positionWorld;
const n1 = mx_noise_float(p.mul(0.8)).mul(0.5).add(0.5);   // large patches
const n2 = mx_noise_float(p.mul(6)).mul(0.5).add(0.5);     // medium
const n3 = mx_noise_float(p.mul(40)).mul(0.5).add(0.5);    // grain
let c = mix(color(0x6b4a3a), color(0x8a5b43), n1);          // 2–3 real colours
// pattern: running-bond brick 0.215 x 0.065 m, 10 mm mortar
const row = floor(p.y.div(0.075));
const bx = p.x.add(row.mod(2).mul(0.11)).div(0.225);
const mortar = smoothstep(0.04, 0.0, fract(bx).min(fract(bx).oneMinus())).max(smoothstep(0.07, 0.0, fract(p.y.div(0.075)).min(fract(p.y.div(0.075)).oneMinus())));
c = mix(c.mul(mx_noise_float(vec2(floor(bx), row)).mul(0.15).add(0.92)), color(0x8d877c), mortar); // per-brick tint
const grime = smoothstep(1.2, 0.0, p.y).mul(n2);           // dirt collects low
c = c.mul(float(1).sub(grime.mul(0.45))).mul(n3.mul(0.2).add(0.9));
const m = new MeshStandardNodeMaterial();
m.colorNode = c.mul(float(1).sub(uWetness.mul(0.35)));
m.roughnessNode = mix(float(0.85), float(0.95), mortar).mul(float(1).sub(uWetness.mul(0.55)));
```
- Noise at 2–3 scales always. One scale = obviously CG.
- Per-cell variation (each brick/plank/tile slightly different) via noise or hash of `floor(cell)`.
- Vary **roughness** with the same masks as colour. Flat roughness is the second giveaway.
- Keep albedo realistic and fairly dark (see `threejs-webgpu-setup`).

## Pattern cookbook
- Planks: `fract(p.x / width)` seams + grain = noise stretched along the board (`p * vec3(2, 2, 60)`), knots = sparse thresholded noise.
- Fabric: `sin(p.x*900)*sin(p.y*900)` weave, check = `step(0.5, fract(p.x*8)) xor step(0.5, fract(p.y*8))`, corduroy = `sin(p.x*600)` ridges in roughness.
- Soil strata by depth: mix 4–5 colours with `smoothstep(depthA, depthB, depth + noise*0.35)`, plus pebble speckles where coarse noise peaks.
- Leather / apples / car paint: `MeshPhysicalNodeMaterial` with `clearcoat 0.5–1`, `clearcoatRoughness 0.2–0.4`.
- Fur / velvet / skin: `MeshPhysicalNodeMaterial({ sheen: 1, sheenRoughness: 0.45 })`, `sheenColorNode` slightly blue-grey for dark fur, warm for light. Add a streak noise stretched along the body axis.
- Metal: metalness 1, colour = reflectance (iron 0.56, brass (0.9,0.75,0.45)), rust mask from noise × wetness × low height.
- Glass windows at night: emissive with per-window random on/off (hash of window cell × `1 - uDaylight`) and warm/cool variation.

## Animation in the vertex shader
Cloth, flags, grass, leaves: `m.positionNode = positionLocal.add(vec3(sin(time*2 + positionWorld.x)*0.03*weight, 0, 0))` where weight = height along the object (0 at the anchor).

## Gotchas (each cost an afternoon)
- `atan(y, x)` is a function, not a method on a node.
- `color(hex)` converts sRGB→linear; `vec3()` does not.
- With a normal map, masks must use `normalWorldGeometry`, not `normalWorld`.
- Put `// @ts-nocheck` at the top of TSL-heavy files; the typings are stricter than the runtime.
- Additive/unlit sprites in an MRT pipeline need `mrtNode` zeroing (see `render-pipeline-post`).
- `positionWorld` on instanced meshes includes the instance transform; for per-instance variety use `instanceIndex` hashed.
- Share materials across meshes; each unique material = a shader compile + state change. Dispose them with the owner.

## Quality bar
Screenshot close (0.5 m), mid (5 m) and far (50 m), at noon and dusk, dry and wet. If any distance looks flat, add the missing noise scale; if it shimmers far away, fade the high-frequency layer with distance.
