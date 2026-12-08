---
name: debug-tools-hooks
description: Build debug affordances into a game from day one - URL flags, a window hook object, a debug HUD, cheat functions to jump to any state, deterministic seeds and frozen time - so agents and humans can reproduce and test anything quickly.
---
# Debug tools and hooks

## URL flags
`?debug` (HUD + cheats), `?q=` preset, `?webgl`, `?hour=`/`?weather=` (freeze), `?post=0`, `?pp=field:val`, `?seed=`, `?skip=intro`, `?showcase` (photo mode), `?debug=physics` (collider lines). Parse once in a `flags.ts`.

## Window hook
```ts
(window as any).__game = { ready: true, game, scene, camera, renderer, pipeline, env, saves,
  setHour, setWeather, cheats: { coins(n), chapter(n, step), teleport(name), give(item, n), unlockAll(), timeScale(x) } };
```
`ready` is set only after the first frames and shader warm-up, so tests can wait on it.

Test helpers worth adding on day one (testers lose whole runs without them): `cheats.teleport(placeName)` with the camera snapped, `cheats.skipStep()` that advances the current quest step properly, `hudText()` returning goal/toast/bubble text as JSON, `shot(name)` with known-good fixed cameras per area, `perf()` returning draw calls/tris/programs/lights.

## Debug HUD (`?debug`)
fps, preset, backend (WebGPU/WebGL2), draw calls, triangles, JS ms per frame, active mode, story flags, player position (tap to copy). Small, top-left, pointer-events none.

## Named places
A `PLACES` table of named spawn points (`'market'`, `'clock tower'`) used by quests, the compass and `cheats.teleport`. One source of truth.

## Determinism
Seeded RNG for world generation and NPC candidates; capped dt; frozen clock flag. Same URL → same picture.

## Logging
`log(category, msg, data)` that is silent unless `?debug=<category>`; errors always go to console (play tests collect them).

## Keep it in production builds
The hooks are tiny and make bug reports from the owner reproducible. Hide the HUD behind the flag; never expose cheats in the UI without it.
