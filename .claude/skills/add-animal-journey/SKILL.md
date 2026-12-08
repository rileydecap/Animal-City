---
name: add-animal-journey
description: Add a new playable animal journey (like the mole) to Animal City: save shape, choose screen, game delegation, world visibility and HUD.
---
# Add an animal journey

Follow how the mole was added (`src/mole/`, `src/animals/mole.ts`). Plan milestones first in `docs/PHASE<N>.md` from `docs/DESIGN.md`.

1. **Model** in `src/animals/<animal>.ts`: a class with `root`, animation blends (`walk`, `dig`...), `update(dt)`, `dispose()`. Real proportions; origin at the feet, facing +z.
2. **Journey save**: `interface <Animal>Journey` + `new<Animal>()` next to the game code; add to `City.journeys` in `src/game/save.ts` and a defaults-merge in `migrate()` so old saves gain new fields.
3. **Choose screen** (`src/ui/screens.ts` `chooseScreen`): turn the locked card into a `button.card.pick` with `data-a`; `onPick(animal)` routes to a name screen.
4. **Game wiring** (`src/game/game.ts`): `new<Animal>Journey(name)` picks a City (last played without this animal, else a free slot, else the oldest); `start<Animal>(city)` hides pelican-only things (flight body, village, Biscuit), builds the controller, sets `state = 'play'`; `end<Animal>()` disposes and restores; `update()` delegates early (`input.update()`, pause, `input.setAction(controller.update(dt))`); `save()` snapshots then `saves.autosave(city, '<animal>')`; title Continue checks `saves.root.last.animal`; pause menu journal/upgrades branch per animal; `pause()` closes the animal's own menus.
5. **Engine hooks** (`src/main.ts`): `GameDeps.setSurface(v)` hides the town/water/rain/sky for underground scenes and flips `pipeline.setUnderground`; `birdPos()` must return the active animal's position (sun shadows, DoF); exposure can be overridden by the controller.
6. **Controls**: reuse Flap/Dive buttons and relabel with `input.setLabels(a, b)`; `input.setPressed(btn, on)` shows a latched toggle. Restore labels on exit.
7. **HUD**: reuse `hud.goal/toast/banner/say/setCoins/update` (compass target, stamina ring). Extra bars go in an animal-specific div with a `body.<animal>` class; hide the trust bar there.
8. Shared economy: reuse `ITEMS` (`src/game/items.ts`) and Biscuit; add item kinds rather than new systems.
9. Test with the `play-test` skill (start, play, quit, Continue, start the pelican afterwards to catch leaks), then `reviewer-pass` and `publish-build`.

## Adding a mode or area inside a journey (learned on the mole's market and sewer)
- Give each mode (e.g. `'dig' | 'up' | 'down'`) its own `updateX(dt)`, camera rig and action label; switch with `enterX()/leaveX()` that also toggle a `body.<animal>-away` class (CSS hides buttons that mode doesn't use).
- Keep the area's lights in a `lightRoot` that is always in the scene, with intensity 0 when inactive: adding/removing lights recompiles every shader (long hitch on phones).
- **Shader warm-up**: show the hidden areas for the first ~3 frames, `await deps.compile()` (`renderer.compileAsync(scene, camera)`), then hide them. Otherwise the first visit freezes for seconds.
- Additive glow sprites need `mrtNode = mrt({normal: vec4(0), velocity: vec4(0), metalrough: vec2(0)})` or AO draws a dark box around them.
- Menus (shops, NPC deals) block the game: `game.update` calls `controller.idle(dt)` while `menuOpen` so animations keep running without input.
- When the player dies/faints inside an area, start the faint before leaving the area so the respawn reads correctly.
- Persist per-area story flags in `journey.story` (small numbers), and rebuild world changes (holes, breaches) from them on load.
- The compass target should point back the way to unfinished goals ("Sewer", "Market") rather than to nothing.

## Upgrades, crew and home base for a journey (learned on mole M3)
- Keep each animal's grid in its own file (`src/mole/moleTracks.ts` mirrors `src/game/tracks.ts`): `TRACKS`, `owned/next/blocker/canBuy`. Gate tiers by a journey-specific progress number (pelican: trust; mole: reputation = Coins earned + steals). Give old saves credit when you add the number (`st.rep ??= …`).
- The controller renders its own Upgrades screen into game.ts's Screen (`renderUpgrades(screen, onBuy)`), so game.ts just swaps.
- One `applyUpgrades()` makes the world match the save (gear on the model, lights, rooms, crew); call it on load and after every purchase, then `d.compile()` so new materials don't hitch later.
- Rooms dug into a voxel world: carve once and flag it in `story` (`rm1..rm5`) since the carve is saved with the tunnels; place furniture every load by probing the floor (`floorAt`).
- Crew on play-time shifts (`Math.floor(playtime / SHIFT)` stored in `story.shift`), not wall time: no offline exploits, and pausing pauses wages. Guarantee at least 1 item per shift so the first wait never pays nothing.
- `renderer.compileAsync` must not overlap: main.ts serialises it (`compiling ??= …`).
- Fast travel (rail cart): its own `ride` mode with a `body.<animal>-ride` class to hide unused buttons; end it inside the destination (e.g. call `enterSewer`) instead of leaving the player at a wall.

## Story chapters and scenes (learned on mole M4)
- Never use `setTimeout` for story beats: it fires after quit, over the title or another animal. Use the controller's game-clock queue (`this.later(ms, fn)` run from `update()` and `idle()`, cleared in `dispose`).
- Anything shown once (an ending card) must also be re-offered on load if the flag isn't set (`chapter >= 6 && !story.endSeen`).
- `dispose()` must remove every body class the journey adds (`<animal>`, `-away`, `-ride`, `-cine`), or the next game loses its buttons.
- A short scripted scene = a `cine` mode in `update()`: fixed camera, hide HUD with a `body.<animal>-cine` class, its own light (the scene's own lamps may vanish with the props), then restore everything at the end.
- Groups that tip or fall need a pivot: set the group's position to the pivot and make the children relative, or rotations fling them from the world origin.
- Story targets: rebuild Sense glows/compass targets from flags in one `refreshStory()`; hide them in every non-dig mode (they draw with depthTest off).
