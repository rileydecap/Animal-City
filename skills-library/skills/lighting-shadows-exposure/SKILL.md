---
name: lighting-shadows-exposure
description: Light a real-time 3D scene for a photographic look - one sun with cascaded shadows that follows the player, sky IBL, practical lamps with a fixed light budget, eye-adaptation exposure, and interiors/underground setups.
---
# Lighting, shadows and exposure

## The setup that looks like a photo
1. **Sun**: one `DirectionalLight`, intensity ~2–5.5 by day, colour from `time-of-day-weather`. Positioned at focus + dir×120, target at focus → shadows always cover the player.
2. **Sky IBL**: `scene.environment` from the baked sky PMREM (`sky-and-atmosphere`). This is your ambient and your reflections. No `AmbientLight`/`HemisphereLight` needed.
3. **Practicals**: a *fixed* small pool of PointLights (preset `maxLampLights`: 0/2/4/6) assigned to the nearest lamps each second. Everything else glows with emissive + bloom only.
4. **Exposure** eases toward a target based on daylight (and per-scene overrides like a dark tunnel).

## Cascaded shadows
```ts
import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js';
L.castShadow = true; L.shadow.mapSize.set(2048, 2048);
L.shadow.bias = -0.0002; L.shadow.normalBias = 0.04; L.shadow.radius = 2;
const csm = new CSMShadowNode(L, { cascades: 3, maxFar: 140, mode: 'practical', lightMargin: 60 });
csm.fade = true; L.shadow.shadowNode = csm;
```
- One cascade on low with a ±40 m ortho box around the player.
- On preset change: dispose `L.shadow.map`, rebuild the CSM node.
- `castShadow` off on: grass, rain, beacons/glows, tiny props, distant crew. `receiveShadow` off on water (it fakes its own).
- Shadow acne → raise `normalBias` first, then bias. Peter-panning → lower bias.

## Light budget rule (huge on phones)
Changing the number of lights recompiles **every** material → multi-second freeze. Create all lights at load and keep them in the scene; switch with `intensity = 0`. Same for `castShadow` toggles: do them at mode changes, then warm up shaders.

Note: in node lighting a light at intensity 0 still costs shader work on every lit fragment. Keep the *pool* small (2–3 lights) and move them to the nearest emitters every ~0.25 s; everything else is emissive + bloom.

## Exposure / eye adaptation
```ts
const target = scene === 'tunnel' ? 2.2 : MathUtils.lerp(1.5, 0.42, env.daylight) * (1 + env.fog * 0.1);
renderer.toneMappingExposure += (target - renderer.toneMappingExposure) * (1 - Math.exp(-dt * 2));
```

## Interiors and underground
- Hide sky domes, sun intensity 0, `castShadow = false`, `environmentIntensity ≈ 0.05`.
- Light with the character's own lamp/glow (a PointLight parented near the camera or head, range 3–6 m, warm) + emissive specks. Raise exposure.
- Tune post: small AO radius, no SSR, no motion blur.

## Night
Moonlight blue (0.45, 0.58, 0.95) at ~0.1; env intensity floor ~0.12 so silhouettes read; windows and lamps emissive; bloom threshold drops (lights glow). Don't make night pitch black — players on phones in daylight can't see it.

## Hero lighting tricks
- Rim light comes free from a low back sun; schedule key moments (title screen, chapter banners, deliveries) at golden hour.
- A subtle fill on the hero in cutscenes: a non-shadowing PointLight at intensity 0 normally, raised only in the shot (budget-safe).
- Contact shadows under small characters: GTAO handles it on high; on low add a soft dark decal disc under the feet.

## Checks
Screenshot noon/dusk/night; look for flat ambient (IBL too low), black shadows (env too low), shadow swimming when the camera moves (texel snapping / bigger cascade), lights popping as you move (pool reassign too fast — fade them).
