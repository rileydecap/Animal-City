---
name: render-pipeline-post
description: Build a cinematic, preset-driven post-processing chain in Three.js WebGPU (MRT, TRAA/SMAA/FXAA, GTAO, SSR, bloom, depth of field, motion blur, vignette, grain) and tune it per scene.
---
# Cinematic post pipeline (Three.js `RenderPipeline` + TSL)

Order that works: **scene (MRT) → AO → SSR → TRAA → bloom → DoF → motion blur → tone map (renderOutput) → vignette → chromatic aberration → grain → FXAA/SMAA**. Lens effects go *after* tone mapping so they act in display space.

## Skeleton
```ts
import { RenderPipeline, UnsignedByteType } from 'three/webgpu';
import { pass, mrt, output, normalView, velocity, metalness, roughness, vec2, vec4, float, mix, screenUV,
         sample, packNormalToRGB, unpackRGBToNormal, renderOutput, uniform } from 'three/tsl';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js';
import { traa } from 'three/addons/tsl/display/TRAANode.js';
import { smaa } from 'three/addons/tsl/display/SMAANode.js';

const pipe = new RenderPipeline(renderer);
pipe.outputColorTransform = false;               // we call renderOutput ourselves
const sp = pass(scene, camera);
const targets: any = { output };
if (p.ao || p.ssr) targets.normal = packNormalToRGB(normalView);
if (p.antialias === 'traa' || p.motionBlur) targets.velocity = velocity;
if (p.ssr) targets.metalrough = vec2(metalness, roughness);
sp.setMRT(mrt(targets));
if (targets.normal) sp.getTexture('normal').type = UnsignedByteType; // halves bandwidth
let color = sp.getTextureNode('output');
const depth = sp.getTextureNode('depth');
```
Only request MRT targets the preset needs; each one costs bandwidth on phones.

## Effects
- **GTAO**: `const a = ao(depth, normal, camera); a.resolutionScale = 0.5; a.radius.value = 0.6;` then `color = vec4(color.rgb.mul(mix(1, a.getTextureNode().sample(screenUV).r, 0.85)), color.a)`. Scale radius to the scene: 0.6 m for a street, 0.1 m inside a 20 cm tunnel.
- **SSR**: half res, `maxDistance` ~12, add on top with a uniform so you can switch it off per scene (tight interiors look wrong).
- **TRAA**: needs velocity; set `useSubpixelCorrection = true`. Ghosting on fast thin things (rain, feathers): use SMAA on lower presets instead.
- **Bloom**: `bloom(color, strength, radius, threshold)`; drive strength/threshold from daylight: night 0.55/0.55 (lamps glow), day 0.06/3.2 (only the sun glint).
- **DoF**: `dof(color, sp.getViewZNode(), focusDist, focalLength, bokeh)`. Focus on the hero each frame (`camera.position.distanceTo(hero)`). The composite still blends half-res fields when bokeh is 0, so push `focalLength` to 1e5 when off.
- **Motion blur**: `motionBlur(color, vel.mul(amount))`; off in interiors and on low presets.
- **Vignette + grain** in one `Fn` after `renderOutput(color)`: vignette `smoothstep(0.95,0.35,len)*0.28+0.72`; grain ~0.011 amplitude weighted to midtones, animated by `time`.

## Additive sprites and the MRT
Additive/unlit glow materials would write garbage normals and velocity, and AO draws a dark box around them. Give them:
```ts
mat.mrtNode = mrt({ normal: vec4(0), velocity: vec4(0), metalrough: vec2(0) });
```

## Per-scene tuning API
Expose small setters instead of rebuilding: `setBloom(s, t)`, `setUnderground(v)` (AO radius, SSR 0, motion 0), `focusDistance/bokeh` uniforms. Rebuild the graph (`pipe.needsUpdate = true`) only on preset change.

## Debugging
`?post=0` renders `renderOutput(color)` straight from the scene pass. Compare screenshots with and without; post should *add* realism, not hide a bad base image.

## Phone budget (portrait iPhone, medium preset)
SMAA + bloom + grain + vignette only. AO/DoF on high. SSR/motion blur ultra only. Bloom and AO at half resolution.
