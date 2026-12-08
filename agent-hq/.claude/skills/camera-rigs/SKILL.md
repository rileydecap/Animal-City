---
name: camera-rigs
description: Third-person camera rigs that feel professional - chase cam with lag, speed pull-back and look-ahead, wall avoidance without raycasting meshes, water/ground clamps, portrait-phone framing, cinematic close-ups, photo/orbit mode and cutscene shots.
---
# Camera rigs

## Chase camera (flying, driving, running)
```ts
// follow heading with lag so turns show the character's side
yaw += wrapAngle(target.yaw - yaw) * (1 - Math.exp(-dt * 3.6));
const dist = (portrait ? 3.6 : 3.2) + speed * 0.08;           // pull back with speed
const height = 0.85 + Math.max(0, -pitch) * 1.2;               // rise in a dive to see the ground
want = pos - forward(yaw) * dist + up * height;
want.y = Math.max(want.y, groundOrWaterAt(want) + 0.6);         // never under water/terrain
look = pos + forward * (1.6 + speed * 0.07) + up * 0.2;         // look ahead to where you're going
camPos.lerp(want, 1 - exp(-dt*5)); camLook.lerp(look, 1 - exp(-dt*8));
camera.position.copy(camPos); camera.lookAt(camLook);
camera.rotateZ(-bank * 0.18);                                   // a touch of roll with the bank
fov = (portrait ? 58 : 48) + clamp((speed - 10) * 0.6, 0, 12);  // wider at speed = sense of speed
```
Use `MathUtils.damp` on FOV and only call `updateProjectionMatrix` when it changed.

## Wall avoidance (cheap, no mesh raycasts)
Keep an AABB list of solids. March 10 steps from the character's eye to `want`; if blocked, try swinging the yaw by ±0.9, ±1.7, π and take the clearest; if all blocked, pull in to the last free fraction (min 0.15). This keeps the camera outside buildings without per-frame raycasts.

## Ground characters (walk, dig, sneak)
Over-the-shoulder offset, lower height (0.6–1.2 m for small animals), slower yaw follow (1.5–2), pitch from a drag gesture that eases back. In tunnels: very close (0.4–0.8 m), clamp inside the tunnel by probing the SDF/voxel field instead of AABBs.

## Portrait phone framing
Vertical FOV 55–60°, camera a bit higher, character placed at ~60% screen height (look target above the character) so the bottom third stays free for thumbs. Verify at 360x640: the character must not sit under the buttons.

## Moments
- **Close-up**: a timer (`closeUp = 2`) blends to a lower, closer, angled shot on deliveries, pickups, level-ups; eases back.
- **Cutscene shots**: a list of `{pos, target, fov, dur}` keyed to story beats, eased with smoothstep; input locked; skippable.
- **Photo mode**: `OrbitControls` with damping, no pan, min/max distance, `maxPolarAngle ≈ 0.53π` (never under ground), DoF focus on the target.

## Player orbit
A horizontal drag on the right half orbits (`orbit` offset in radians) that decays back to 0 (`orbit *= exp(-dt*0.8)`) so the camera returns behind the character on its own.

## Snapping
`snap()` after teleports, respawns and mode switches, so the camera doesn't fly across the map.

## Debugging
Expose the rig on the debug hook; in tests override `update` to fix the camera for repeatable screenshots. Test against walls, in corners, at max speed, at 360x640.
