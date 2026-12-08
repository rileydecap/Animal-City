---
name: headless-playtest
description: Drive a browser game in headless Chromium with Playwright at phone sizes - a generic steps-file runner, debug hooks to read and set state, scripted input, screenshots and image review, error capture, and the SwiftShader timing gotchas.
---
# Headless play testing

## The runner (`tools/play.mjs`)
```js
import { chromium } from 'playwright-core';  // or 'playwright'; in Claude cloud use the preinstalled Chromium
import fs from 'fs';
const [out, w, h, q, setup, stepsFile] = process.argv.slice(2);
const steps = JSON.parse(fs.readFileSync(stepsFile, 'utf8'));  // [[waitMs, "js" | "shot"], ...]
const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const logs = []; p.on('console', m => ['error','warning'].includes(m.type()) && logs.push(m.text())); p.on('pageerror', e => logs.push('pageerror: ' + e.message));
await p.goto('http://localhost:4173/?' + q);
await p.waitForFunction(() => window.__game?.ready, null, { timeout: 90000 });
if (setup) await p.evaluate(setup);
let n = 0;
for (const [ms, js] of steps) { await p.waitForTimeout(ms); if (js === 'shot') { await p.screenshot({ path: `${out}${n++}.png` }); continue; } const r = await p.evaluate(js); if (r !== undefined) console.log(JSON.stringify(r)); }
console.log(logs.slice(0, 10).join('\n')); await b.close();
```
Serve the build: `npm run build && nohup npx vite preview --port 4173 >/tmp/preview.log 2>&1 &` (rebuild after edits; the server keeps serving `dist/`).

## Debug hooks the game must expose
`window.__game = { ready, game, camera, renderer, scene, env, setHour, setWeather }`. Gameplay classes keep fields reachable (TS `private` is fine at runtime). Add input flags the test can set: held buttons, keys set, queued action.

## Writing a test
1. Start state: click through screens (`document.querySelector('.screen.title [data-a=new]').click()`) or call a shortcut (`game.newJourney('Test')`).
2. Set state directly to reach the moment fast: teleport, give coins, set story flags, freeze time (`?hour=11`).
3. Drive input for a while, read state back as JSON (`JSON.stringify({mode, pos, coins})`).
4. Screenshots at key moments; **open every screenshot and look** before claiming anything.
5. Repeat at 390x844 and 360x640 (and one landscape desktop size).

## Make the driver robust
- Append each printed result to a log file as you go (`fs.appendFileSync`), so a run killed by `timeout` still leaves its output. Don't pipe the driver through `tail`.
- Support a `"reload"` step (`await p.reload(); await p.waitForFunction(() => window.__game?.ready)`) for save/reload tests.
- Ask for missing hooks (teleport to named places, skip a tutorial step, read HUD text, named camera shots) as a ticket instead of reverse-engineering positions each run.

## Gotchas
- Wrap runs in `timeout 115` (tool calls die at 120 s); keep each run < ~100 s of steps; split long scenarios.
- SwiftShader ≈ 5 fps; the game caps dt (1/20), so game time runs slow. Judge logic and looks, never frame rate.
- Heavy scenes can make a screenshot time out (30 s): use `q=low` for logic checks, higher presets for beauty shots with fewer steps.
- First frame after a scene change compiles shaders (seconds). Wait before the shot.
- Teleports leave the camera lagging ~1 s: call the rig's `snap()` or wait.
- `ERR_CONNECTION_REFUSED` = preview server died; restart it.
- Read the printed page errors at the end every time.

## Fixed-camera shots for comparisons
Override the rig's update (`game.cam.update = () => {}`), set `camera.position` and `lookAt`, freeze time and weather. Same shot before/after a change = honest comparison.
