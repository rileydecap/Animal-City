---
name: movement-controllers
description: Write character movement that is easy to control and feels physical - an energy-based flight model, ground walking with slopes and steps, swimming, digging through terrain, landing quality, stamina, and mode state machines - tuned with named constants.
---
# Movement controllers

## Shape every controller the same way
```ts
type Mode = 'idle' | 'move' | 'air' | 'landing' | 'swim';
class Controller {
  pos = new Vector3(); vel = new Vector3(); yaw = 0; mode: Mode = 'idle'; modeT = 0; stamina = 100;
  update(dt, inp: InputState) { this.modeT += dt; switch (this.mode) { /* per-mode update */ } this.sync(); }
  events: { onLand?, onBump?, onSplash?, onStep? }   // the game hooks sound, particles, scoring here
}
```
Named constants at the top (`G`, `DRAG`, `THRUST`, `STALL`, `WALK_SPEED`) with a comment saying what each produces ("glide trim ≈ 11 m/s"). Tune by changing those, never by sprinkling magic numbers.

## Flight: an energy model (easy to fly, physical underneath)
- Speed is along the path. `acc = -G*0.7*sin(pitch) - DRAG*speed² + (flapping ? THRUST : 0)` → diving trades height for speed, climbing bleeds it.
- The stick sets a **target pitch**; damp toward it. Flapping adds pitch-up. Dive tucks (−0.75) and lowers drag.
- Coordinated turn: `bank` damps toward `steerX * 0.85`; `yawRate = G * tan(bank) / max(speed, 6)`.
- Stall: below STALL+1.5 without flapping the nose drops and the body mushes down.
- Ground effect near the surface: less drag, pitch floor so you skim instead of ploughing in.
- Stamina: flapping costs, gliding/skimming restores; load (passengers, cargo) multiplies cost.
- Soft ceiling and world bounds that redirect gently, never hard walls.

## Ground: walk/run/sneak
Velocity toward `input × speed` with acceleration 8–12 m/s² and turn-in-place under 0.5 m/s. Snap to ground with a downward probe; climb steps up to 0.3 × body height; slide on slopes > 45°. Coyote time 0.1 s and jump buffer 0.1 s if jumping exists. Camera-relative input (forward = camera forward flattened).

## Swimming
Buoyancy toward `waterHeight(x, z)` (use the water's CPU mirror) with damping; slower turn; take-off from water = a pattering run with lower initial speed.

## Digging / tunnelling
Move inside an SDF: dig carves a sphere ahead, movement is blocked by solid samples; gravity off in tunnels, on in open caves. Pace limited by soil hardness (depth-dependent) so upgrades matter.

## Landing quality
On contact compare vertical speed and total speed: soft/ok/hard → rewards, passenger reactions, sound. Animate a short `landing` mode that lerps to the perch point with a flare, so contact never pops.

## Collision without a physics engine
Swept AABB tests against a solids list: resolve along the smallest penetration axis; tops can be slopes (`solidTop(s, x)`). Bumps report speed for comedy reactions. Use Rapier (`rapier-physics`) when you need stacking, ragdolls, vehicles or many dynamic bodies.

## Tuning loop
Expose constants on a debug object, test in a scripted run (fly a fixed input sequence, log speed/height every 0.5 s), compare against targets written in the design doc (glide speed, dive top speed, climb rate). Then a human feel pass.
