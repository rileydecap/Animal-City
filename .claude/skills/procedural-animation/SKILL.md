---
name: procedural-animation
description: Animate code-built characters without keyframes - frame-rate-independent damping, gait cycles for walk/run/hop, wingbeats and digging, breathing and idle looks, look-at, secondary motion, and blending between states from a small pose struct.
---
# Procedural animation

## The core primitive: damp
```ts
MathUtils.damp(current, target, lambda, dt)   // = lerp(current, target, 1 - exp(-lambda*dt))
```
Use it for every value that follows another (bank, head turn, flap amount, camera). Never `lerp(a, b, 0.1)` per frame: it depends on frame rate.

## Pose struct, not animation clips
The controller writes intent (`walk` 0..1 speed, `dig` 0..1, `flap` -1..1, `fold` 0..1, `headYaw`). The model's `update(dt)` turns it into joint rotations. Blending is just `mix` of poses by those weights.

## Gaits
```ts
phase += dt * stepRate * (0.4 + walk);                     // cadence rises with speed
const legA = Math.sin(phase * Math.PI * 2), legB = Math.sin((phase + 0.5) * Math.PI * 2);
hipL.rotation.x = legA * 0.5 * walk; hipR.rotation.x = legB * 0.5 * walk;
body.position.y = baseY + Math.abs(Math.sin(phase * Math.PI * 2)) * 0.01 * walk;  // bob twice per cycle
body.rotation.z = Math.sin(phase * Math.PI * 2) * 0.04 * walk;                      // weight shift
```
- Quadrupeds: diagonal pairs (walk: 4 phases 0, .25, .5, .75; trot: diagonals at 0/.5). Hop (rabbit, frog): both hind legs + body arc on a parabola.
- Lift the foot (y) only during the swing half: `max(0, sin)`.
- Match stride to ground speed or feet slide: `stepRate = speed / strideLength`.

## Wings
Downstroke faster than upstroke (`flap = sin(p)` warped: `p + 0.3*sin(p)`), wingtips lag the arm by ~0.15 phase, fold blends to a tucked pose when gliding. Fire `onFlapBeat` at the bottom of the downstroke for sound and stamina.

## Digging/working loops
A 2-beat cycle: power stroke (fast, 35% of cycle) + recovery (slow). Add a body lunge on the power stroke and dirt particles at the hand position on the beat.

## Life when idle (this sells realism)
- Breathing: chest scale `1 + sin(t*1.6)*0.01`.
- Look-around: every 2–6 s choose a new head target (random yaw ±0.6, pitch ±0.2, or toward the camera/player/NPC); damp toward it with lambda 3–5.
- Blinks every 3–7 s, 0.12 s long.
- Weight shifts, ear/tail flicks, preening (birds), sniffing (snout wiggle `sin(t*18)` for 0.5 s bursts).
- Mood: excited = faster idle and little hops (`max(0, sin(t*10))*0.03*excited`).

## Secondary motion
Tails, ears, straps, pouches: a spring per part. `vel += (target - pos)*k*dt; vel *= exp(-damping*dt); pos += vel*dt;` k≈60, damping≈8 → a lively overshoot.

## Banking and leaning
Lean into turns proportional to lateral acceleration (`bank = damp(bank, steer * 0.85, 4, dt)`); apply as roll to the body and a little to the camera.

## Events from animation
Animation knows when a foot plants or a wing beats: expose callbacks (`onStep`, `onBeat`) for audio, dust, and stamina. Never time sounds separately.

## Check
Record a short sequence of screenshots (every 100 ms of game time) in a play test and view them as a strip: look for foot sliding, popping between states, and robotic regularity (add 5–10% random variation to rates).
