---
name: rapier-physics
description: Add Rapier 3D physics to a Three.js game - async init, fixed-step world, colliders from level geometry, kinematic character controller, dynamic props, sensors/triggers, raycasts, syncing meshes, and phone performance limits.
---
# Rapier physics (`@dimforge/rapier3d-compat`)

Use Rapier when you need dynamic bodies (crates, carts, ragdoll-ish props), robust character collision on complex level geometry, or triggers. For a single flying character against boxes, a hand-written controller is simpler (`movement-controllers`).

## Init (WASM, async)
```ts
import RAPIER from '@dimforge/rapier3d-compat';
await RAPIER.init();                                   // once, during the loading screen
const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
world.timestep = 1 / 60;
```
Check the installed version's changelog for API changes before writing code (`npm view @dimforge/rapier3d-compat version`).

## Fixed step with interpolation
```ts
acc += dt; while (acc >= world.timestep) { world.step(eventQueue); acc -= world.timestep; }
// render: lerp mesh transforms between previous and current body positions by acc / timestep if motion looks jittery
```
Cap steps per frame (e.g. 4) so a hitch can't spiral.

## Static level colliders
- Boxes: `RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setRotation(q)` on a fixed body.
- Terrain/merged meshes: `ColliderDesc.trimesh(vertices: Float32Array, indices: Uint32Array)` — fine for static, avoid for dynamic.
- Heightfields for terrain grids: `ColliderDesc.heightfield(nrows, ncols, heights, scale)`.
- Build colliders from the same data you build visuals from (the solids list), not from render meshes after the fact.

## Character controller
```ts
const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y, z));
const col = world.createCollider(RAPIER.ColliderDesc.capsule(halfHeight, radius), body);
const cc = world.createCharacterController(0.01);      // skin offset
cc.enableAutostep(0.3, 0.2, true); cc.enableSnapToGround(0.3); cc.setMaxSlopeClimbAngle(45 * Math.PI / 180);
cc.computeColliderMovement(col, desiredDelta);
const m = cc.computedMovement(); const p = body.translation();
body.setNextKinematicTranslation({ x: p.x + m.x, y: p.y + m.y, z: p.z + m.z });
const grounded = cc.computedGrounded();
```

## Dynamic props
`RigidBodyDesc.dynamic()` + collider with density, friction 0.6–0.9, restitution 0–0.2. Put them to sleep (default) and cap the count (phones: ~50 active). Sync: `mesh.position.copy(body.translation()); mesh.quaternion.copy(body.rotation())`.

## Triggers
`ColliderDesc.ball(r).setSensor(true).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS)`; drain `eventQueue.drainCollisionEvents((h1, h2, started) => …)` after stepping. Map collider handles → game objects in a `Map`.

## Queries
`world.castRay(new RAPIER.Ray(origin, dir), maxToi, true)` for line of sight, camera collision, ground probes; `world.intersectionsWithShape` for overlap checks.

## Collision groups
`setCollisionGroups((membership << 16) | filter)` so the camera ray ignores characters, pickups ignore each other, etc.

## Save/load
Don't serialise the world; save game state (positions of persistent props) and rebuild. Rapier has `world.takeSnapshot()` for quick restore within a session.

## Debug
`world.debugRender()` returns line vertices/colours → draw with `LineSegments` behind `?debug=physics`.
