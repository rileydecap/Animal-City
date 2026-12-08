---
name: new-web-game-kickoff
description: Start a new browser 3D game from zero (Vite + TypeScript + Three.js WebGPU) with the folder layout, boot sequence, debug hooks and docs that let many agents work on it for weeks.
---
# Kick off a new web 3D game

Use on day one of any new game, before writing gameplay. The goal is a repo where a fresh agent can boot, test and extend the game without asking anyone.

## 1. Scaffold
```bash
npm create vite@latest my-game -- --template vanilla-ts
cd my-game && npm i three && npm i -D @types/three playwright-core
# optional physics: npm i @dimforge/rapier3d-compat
```
`package.json` scripts: `"dev": "vite --host"` (so a phone on the LAN can open it), `"build": "tsc --noEmit && vite build"`, `"check": "tsc --noEmit"`, `"preview": "vite preview --host"`.
`vite.config.ts`: `base: './'` so the build works from any folder or artifact host.

## 2. Folder layout (proven over months on Animal City)
```
src/
  main.ts            boot: renderer, loading screen, frame loop, debug hooks
  core/              environment state (time/weather), quality presets, constants
  render/            sky, water, weather, post pipeline, materials, texture bakers, shared uniforms
  world/             level builders (static geometry, props), geometry helpers
  <characters>/      one file per animal/character model (class with root, update, dispose)
  game/              game loop owner (game.ts), input, camera rigs, save, economy, story, audio
  <mode>/            a self-contained mode or second playable character (its own controller)
  ui/                HUD, screens (title, pause, shop), style.css
tools/play.mjs       headless play-test driver (see headless-playtest skill)
docs/DESIGN.md       design doc copy; docs/PHASE<N>.md per build phase
public/assets/CREDITS.md  every third-party asset with licence
CLAUDE.md            owner, priorities, test device, commands, overrides
```

## 3. Boot sequence (main.ts)
1. Create renderer (see `threejs-webgpu-setup`), `await renderer.init()`.
2. Read quality preset (`graphics-quality-presets`).
3. Show a loading screen with a progress bar and *funny, in-world* notes ("Weathering the planks…"). Yield between steps with `await new Promise(r => setTimeout(r, 0))` so the bar paints.
4. Bake textures, build sky, world, characters.
5. `renderer.setAnimationLoop(frame)`; `await game.init()`; warm shaders (`shader-warmup`); fade the loader.
6. Expose `window.__game = { ready: true, game, camera, renderer, scene, env, ... }` for tests.
7. `boot().catch(e => show "This device could not start the 3D view" + message)`. Never a blank screen.

## 4. The frame loop
```ts
const clock = new Timer();
function frame() {
  clock.update();
  const dt = Math.min(clock.getDelta(), 1 / 20); // cap: tab switches and hitches must not teleport things
  env.update(dt);           // time of day, weather
  pushGlobalUniforms();     // once per frame, shared by every material
  game.update(dt, clock.getElapsed());
  sky.update(dt, focus); water.update(camera.position);
  pipeline.render();
  governor(dt);             // fps meter + auto quality step-down
}
```

## 5. URL flags from day one
`?webgl` (force WebGL2), `?q=low|medium|high|ultra`, `?hour=11` (freeze clock), `?weather=rain`, `?debug`, `?post=0` (no post), `?pp=key:val` (override preset fields), `?showcase` (photo mode without gameplay). These make screenshots reproducible and A/B checks trivial.

## 6. Docs to write before code
- `CLAUDE.md`: owner, test device (e.g. iPhone portrait 390x844 and 360x640), quality bar, commands, rules (no public publishing / spending without asking).
- `docs/DESIGN.md` from the `game-design-doc` skill; `docs/PHASE0.md` (graphics slice) with milestones.
- Plan phases: **0 graphics showcase** (one beautiful place + one hero character, photo mode) → **1 vertical slice** (core loop 10 minutes, one chapter) → **2+** content and systems. Ship a playable build at every milestone.

## Done when
`npm run build` passes, the showcase loads on a phone, `__game.ready` is true in headless Chrome, and `CLAUDE.md` tells a new agent everything above.
