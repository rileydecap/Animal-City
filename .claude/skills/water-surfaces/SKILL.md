---
name: water-surfaces
description: Realistic real-time water in Three.js TSL - Gerstner swell on the GPU with a matching CPU height function, detail normals, Fresnel reflection (planar or sky probe), depth-based refraction and absorption, contact foam, sun glint and rain ripples, cheap enough for phones.
---
# Water (ocean, harbour, river, pond, sewer)

## Mesh that follows the camera
- One `PlaneGeometry(2,2,seg,seg)` rotated flat, vertices remapped radially: `k = pow(r, 2.6) * size / r` → dense near the centre, huge far out. `seg` from the quality preset (96–384).
- Each frame **snap** its offset to a grid (`round(cam.x/4)*4`) and feed the offset into the shader so waves stay world-anchored and don't swim.
- `frustumCulled = false`, `renderOrder = 1`, transparent with `depthWrite: true`, `MeshBasicNodeMaterial` (we compute all lighting ourselves).

## Waves: Gerstner sum in `positionNode`
Six waves, wavelengths 18 → 1.15 m, amplitude ~len/110, steepness 0.35–0.55, directions spread ±70° around the wind. `omega = sqrt(9.81 * k)` (deep-water dispersion) makes them move believably. Fade displacement to 0 beyond ~260 m.
```ts
ph = dot(dir, xz) * k - time * omega;  disp += vec3(a*q*dir.x*cos(ph), a*sin(ph), a*q*dir.y*cos(ph));
normal: n.xz -= a*k*dir*cos(ph); n.y -= a*k*q*sin(ph)   // analytic, evaluate in the fragment for crisp highlights
```
**CPU mirror**: write `heightAt(x, z, t)` with the same constants so boats bob, birds float, and the camera never dips under the surface. Pass the same `t` the shader sees.

## Fragment recipe (order matters)
1. Normal = Gerstner normal + 2–3 scrolling normal-map samples at different scales/directions (domain-warp the UV with low-freq noise to kill tiling) + rain ripples (`mx_noise_float(vec3(xz*6, t*4))`) × `uRain`.
2. Flatten the normal with distance (`smoothstep(40, 350, dist)`) or it sparkles/aliases.
3. Fresnel: `0.02 + 0.98 * (1 - N·V)^5`.
4. Reflection: sky probe `pmremTexture(envTex, reflect(-V, N) with |y|, roughness)`; on high presets a `reflector({ resolutionScale })` planar reflection distorted by `N.xz` and smeared vertically (3 taps) like real water.
5. Refraction: sample `viewportSharedTexture(screenUV + N.xz*0.035/(1+dist*0.05))`; depth of the water column from `viewportDepthTexture` (`positionView.z - sceneZ`). Reject distorted samples that land in front of the surface.
6. Absorption: `exp(-vec3(2.2, 0.95, 0.8) * depth)` (red dies first → green-teal harbour; use (0.45,0.09,0.06) for clear tropical, brown for rivers/sewers). Mix toward a deep colour × daylight.
7. Subsurface glow on wave faces toward the sun (cheap pow lobe × sunColor × teal).
8. Foam: contact (`smoothstep(0.35, 0, depth)`) × animated noise mask, plus crests when choppy; fade beyond 80 m.
9. Sun glint: `pow(N·H, 900)*60 + pow(N·H, 120)*1.5`, killed by fog and rain.
10. `alpha = smoothstep(0, 0.06, depth)` so the shoreline never has a razor seam.

## Weather hooks
`uChop = 1 + rain*0.8`; reflection roughness up with rain/fog; tide via a global `uTide` added to y and to `heightAt`.

## Small/indoor water (sewers, puddles, ponds)
Skip Gerstner; flat plane with two scrolling normals, strong absorption (murky), slow flow along a direction, debris specks. Puddles: a mask in the ground material (`uWetness` × low-frequency noise in hollows) with roughness → 0.05 and darkened albedo.

## Gotchas
- The water must render after opaque geometry (it samples the viewport); keep `transparent: true`.
- Update the probe texture when the environment is re-baked (`setEnvironment(tex)`).
- On WebGL2 fallback `viewportSharedTexture` costs a copy; on low preset skip refraction and use a flat deep colour.
