---
name: play-test
description: Drive Animal City in headless Chrome at phone sizes, script input, and take screenshots to check a change really works and looks right.
---
# Scripted play test

Use after any gameplay or visual change, before the reviewer pass.

1. Build and serve: `npm run build`, then once per session `nohup npx vite preview --port 4173 >/tmp/preview.log 2>&1 &` (it serves `dist/`, so rebuild after edits; no restart needed).
2. Write a steps file `/tmp/steps.json`: `[[waitMs, "js"], ...]`. A step whose js is `"shot"` saves `<prefix><n>.png`. A step that returns a value prints it as JSON (use `JSON.stringify({...})` to read state).
3. Run, always under `timeout 115` (tool calls die at 120 s):
   `timeout 115 node tools/play.mjs /tmp/run_ 390 844 "webgl&q=medium&hour=11" "" /tmp/steps.json`
   Repeat at `360 640`. Query flags: `webgl` (SwiftShader can't do WebGPU), `q=low|medium|high`, `hour=` freezes the clock, `debug`, `showcase`.
4. Open every screenshot with Read and look before claiming anything. SwiftShader runs ~5 fps and dt is capped at 1/20, so game time runs slow: judge looks and logic, never frame rate.

## Hooks (window.__ac)
- `__ac.game` is the Game. Private fields are reachable at runtime.
- Input: `__ac.game.input.flapTouch = true` holds Flap/Dig, `diveTouch` holds Dive/Sense, `input.keys.add('KeyA')` steers (W/A/S/D), `input.actionQueued = true` presses the action button.
- Pelican: click through `.screen.title [data-a=new]`, `.screen.choose [data-a=pelican]`, `.screen.name [data-a=go]`.
- Mole: `__ac.game.newMoleJourney('Digby')`; then `__ac.game.mole` (pos, yaw, j, soil, market, glows). Teleport with `m.pos.set(...)` and rebuild `m.trail` so the camera follows.
- Fixed camera: override the per-frame camera (pelican: `__ac.game.chase.update = () => {}`; mole: wrap `updateUp`/`camera`), then set `__ac.camera.position` and `lookAt`.
- Menus: `.hud-menu` opens pause; `.screen.pause [data-a=quit|journal|upgrades]`.

## Gotchas
- A screenshot can time out (30 s) when a scene is heavy in SwiftShader: use `q=low` for gameplay checks and keep each run under ~100 s of steps. New materials compile on first sight, so the first frame after a scene change can take many seconds; warm them up at load (see `warm` in `src/mole/moleGame.ts`).
- `ERR_CONNECTION_REFUSED`: the preview server died; start it again.
- Teleporting leaves the camera lagging for ~1 s; wait before the shot.
- Errors from the page are printed at the end; read them.

## Save and load tests
- Saves live in IndexedDB (`src/game/save.ts`), not localStorage. `tools/play.mjs` starts a fresh browser each run, so a save never survives between runs.
- To test save then reload, drive one browser with `chromium.launchPersistentContext(dir)` and reload the page inside the same run, or seed the save in-page through `__ac.game.saves` before opening the title's "Load a journey" list.
- The title's "Load a journey" lists every City's journeys with Play buttons; check it after any change to the save shape.
