---
name: threejs-webgpu-setup
description: Set up Three.js WebGPURenderer with automatic WebGL2 fallback, TSL node materials, correct colour management, tone mapping, resize/DPR handling and portrait-phone camera framing.
---
# Three.js WebGPU renderer setup

Import everything from `three/webgpu` (classes) and `three/tsl` (shader nodes). Addons come from `three/addons/...`. Do not mix `three` and `three/webgpu` imports: you get two copies of Three and silent material failures.

## Renderer
```ts
import { WebGPURenderer, PerspectiveCamera, Scene, ACESFilmicToneMapping } from 'three/webgpu';
const params = new URLSearchParams(location.search);
const renderer = new WebGPURenderer({ canvas, antialias: false /* post AA instead */, forceWebGL: params.has('webgl') });
await renderer.init();                                  // required before first render
const isWebGPU = !!(renderer.backend as any).isWebGPUBackend; // false = WebGL2 fallback
renderer.toneMapping = ACESFilmicToneMapping;           // or AgXToneMapping (flatter, less saturated)
renderer.toneMappingExposure = 1;
renderer.shadowMap.enabled = true;
```
- iOS Safari 26+ has WebGPU; older iPhones fall back to WebGL2 automatically. Headless Chrome on cloud machines has no GPU: use `?webgl` with SwiftShader.
- If you use a post pipeline (`render-pipeline-post`), tone mapping happens in `renderOutput()` there; set `pipeline.outputColorTransform = false`.

## Colour management (the #1 cause of washed-out or neon scenes)
- `color(0xhex)` / `new Color(0xhex)` take sRGB hex and convert to linear. `vec3(r,g,b)` and vertex colours are **linear** already.
- Albedo textures: `tex.colorSpace = SRGBColorSpace`. Normal/roughness/data: `NoColorSpace`.
- Real-world albedos are darker than you think: fresh snow 0.8, concrete 0.35, grass 0.15, asphalt 0.06 (linear). With ACES and exposure ~0.4 by day they look right.

## Resize and pixel ratio
```ts
const resize = () => {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, preset.maxDpr)); // phones: cap 1.5, low: 1
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w < h ? 58 : 48;  // portrait needs a wider vertical FOV or the world feels cramped
  camera.updateProjectionMatrix();
};
addEventListener('resize', resize); resize();
```
- CSS: `canvas { position: fixed; inset: 0; width: 100%; height: 100%; touch-action: none; }` and `html,body { overflow:hidden; user-select:none; -webkit-touch-callout:none }`.
- Viewport meta: `width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no`.
- For photo/showcase shots, rule-of-thirds framing without moving the camera: `camera.setViewOffset(w, h, w*0.17, h*-0.12, w, h)`.

## Camera near/far
Keep `near` as large as the game allows (0.05 for small animals, 0.1–0.3 otherwise) and `far` just past the sky dome. Bad ratios cause shadow acne and z-fighting on distant roofs.

## Node materials
Use `MeshStandardNodeMaterial` / `MeshPhysicalNodeMaterial` / `MeshBasicNodeMaterial` and set `colorNode`, `roughnessNode`, `normalNode`, `positionNode`, `emissiveNode`, `opacityNode`. See `tsl-procedural-materials`.

## Shared global uniforms
Make one `uniforms.ts` that exports `uniform()` nodes (`uSunDir`, `uDaylight`, `uWetness`, `uFog`, `uRain`, `uWind`). Update them once per frame in `main.ts`; every material reads them. No per-material plumbing.

## Error handling
Wrap boot in `.catch` and show a readable message on the loading screen. Log `renderer.backend` name in the debug HUD so bug reports say which path ran.

## Gotchas
- `renderer.compileAsync(scene, camera)` must not overlap with itself; serialise it (`shader-warmup`).
- Adding/removing lights at runtime recompiles all materials. Keep light count fixed; toggle intensity.
- `InstancedMesh` with a custom `vertexNode` still needs instance matrices set (identity is fine).
- `frustumCulled = false` on sky domes, water that follows the camera, GPU-positioned particles.
