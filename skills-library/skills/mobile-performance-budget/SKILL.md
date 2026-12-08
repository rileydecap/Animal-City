---
name: mobile-performance-budget
description: Keep a browser 3D game smooth on phones - frame budget per system, draw call and triangle targets, per-frame allocation, light and shader rules, post costs, texture memory, saves, and how to measure when the cloud has no GPU.
---
# Mobile performance budget

Target: 60 fps on a recent iPhone at medium, never below 30 on low. Thermal throttling halves GPU after a few minutes — budget for the throttled phone.

## Budget sheet (medium preset, portrait)
| Item | Budget |
|---|---|
| Draw calls | < 250 (check `renderer.info.render.drawCalls`) |
| Triangles | < 600k on screen |
| JS per frame | < 4 ms (game + AI + UI) |
| Post | SMAA + bloom + grain only |
| Shadow map | 2048, 2 cascades |
| Lights | ≤ 2 point lights + sun |
| Texture memory | < 150 MB |
| DPR | ≤ 1.5 |
| Save size | < 1 MB per slot |

## Causes → fixes
- **Draw calls**: merge static geometry per material per area; InstancedMesh for repeats; share materials; hide whole areas when not visible.
- **Overdraw**: big transparent layers (fog cards, glass, particles) — use alpha-test or additive small sprites; limit shell fur on large screen areas.
- **Per-frame allocation**: no `new Vector3()`/arrays/closures in hot loops for big sets (> 50); reuse scratch objects. GC hitches look like random stutters.
- **Light count changes** recompile everything → fixed pools, intensity toggles.
- **First-sight compiles** → `shader-warmup`.
- **Dynamic meshing** (voxels): dirty sets, ≤ 20 Hz, cap per flush.
- **Env map re-bakes**: reuse the render target; rate-limit by sky change.
- **DOM**: write only changed text; transform/opacity only.
- **Audio**: stop finished nodes; ≤ ~24 simultaneous voices.

## Measuring without a real phone
Cloud headless uses SwiftShader (CPU), so fps is meaningless there. Measure *causes*: draw calls, triangles, `performance.now()` around game.update, meshing, saves; allocation via `performance.memory` deltas in Chrome; count materials/programs (`renderer.info.programs?.length`). Compare before/after a change and record numbers in the PR.

## On a real phone
Safari Web Inspector timeline over USB, or an on-screen debug HUD (`?debug`) with fps, preset, draw calls, JS ms. Play 10 minutes for thermal behaviour.

## Rule
Every PR with visual or system changes lists: draw calls and triangles before/after in the 3 main scenes, and anything new per preset.
