---
name: gpu-particles-effects
description: Cheap, good-looking effects in Three.js TSL - GPU-positioned rain/snow/dust around the camera, splashes and dirt bursts with pooled instanced particles, glow sprites, guidance beacons and checkpoint rings, all MRT-safe and phone-friendly.
---
# GPU particles and effects

## Weather particles positioned entirely on the GPU
One `InstancedMesh` of a thin quad, `count` from the preset (1.5k low → 10k ultra). In `vertexNode`:
- per-instance randoms from `h11(instanceIndex + k)`;
- fall = `fract(r.y - time*speed/boxH)`;
- world-anchored wrap around the camera: `lo = center.xz - box/2; wrapped = lo + mod(p.xz - lo, box)` (drops don't slide with the camera);
- cylindrical billboard (vertical streak, faces the camera horizontally), slant with wind;
- output `cameraProjectionMatrix * cameraViewMatrix * vec4(world, 1)`.
Colour: lit by fog colour + a little sun, alpha × `uRain`, additive, `depthWrite false`, `fog false`. Hide the mesh when amount < 0.02. Instance matrices must still exist (identity).

## Bursts (splash, dirt, sparks, feathers, coins)
Pool: one InstancedMesh per effect type with ~64–256 slots, CPU-simulated (position, velocity, life) with gravity and drag; write matrices only for live slots and set `count`. `emit(pos, n, speed, spread)`. Scale down over life; tint per particle by hash.

## Glow sprites and beacons
- Light column: open cylinder, additive, alpha fades up the height (`(1 - uv.y)^1.6`), pulse `sin(time*2.2)*0.15+0.85`.
- Ground ring: `RingGeometry`, pulsing alpha.
- Checkpoint ring: torus with additive pulsing colour; next = orange, later = blue, passed = fades.
- `castShadow = false`, `userData.noShadow = true`, `renderOrder` 5–6, `fog: false`.

## MRT safety
Every additive/unlit effect in a pipeline with normal/velocity MRT: `mat.mrtNode = mrt({ normal: vec4(0), velocity: vec4(0), metalrough: vec2(0) })`, or AO/TRAA draw dark boxes and ghost trails.

## Small touches that sell realism
Dust motes in light shafts indoors, pollen over grass, sea spray near breaking water, ripples where a character lands, breath fog in cold, bubbles when diving, dirt clods when digging (instanced + physics-light), fireflies at dusk (emissive points, wander noise).

## Budget
Effects should cost < 1 ms on a phone: no per-particle DOM, no per-frame allocation, no transparency sorting of thousands (use additive or alpha-test).
