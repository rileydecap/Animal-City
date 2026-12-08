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
