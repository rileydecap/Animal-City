---
name: add-playable-character
description: Add a second (third, ...) playable character with its own way to play to an existing game - separate journey save, choose screen card, controller delegation, mode-specific camera/controls/HUD, hiding world parts, shared economy, and leak-free switching.
---
# Add a playable character

Each playable character is "its own game" sharing the world and economy.

## Steps
1. **Plan**: a `docs/PHASE<N>.md` with the character's core verb, earn loop, chapters, upgrade grid, and milestones M1..M5 (M1 = core verb + first sale).
2. **Model** (`procedural-character-modeling`): class with `root`, pose inputs, `update`, `dispose`.
3. **Journey save**: `interface <Char>Journey` + `new<Char>()`; add to the slot's journeys and to `migrate()` defaults-merge.
4. **Choose screen**: the locked card becomes a pick button; route to the name screen.
5. **Controller** (`src/<char>/<char>Game.ts`): owns its model, camera rig, modes, story, upgrades; `update(dt): actionLabel|null`, `idle(dt)` while menus are open, `snapshot()` into the journey, `dispose()`.
6. **Game delegation**: `start<Char>(slot)` hides other characters' things, builds the controller, sets state; `update()` delegates early; `save()` snapshots then autosaves; `end<Char>()` disposes and restores everything it hid.
7. **Engine hooks**: a `setSurface(v)` style switch for areas that need the world hidden (underground, interiors); "focus position" getter returns the active character (shadows, DoF, audio listener); exposure override.
8. **Controls**: reuse the same buttons, relabel per mode, restore on exit.
9. **HUD**: reuse goal/toast/banner/coins/compass; character-specific bars in their own element under `body.<char>`.
10. **Economy**: reuse the shared item table and market; add item kinds, not new systems.

## Inside a character: modes and areas
Each mode (`dig | surface | sewer | ride`) has `enterX/leaveX/updateX`, its own camera and action label, and a body class that hides unused buttons. Area lights always in the scene at intensity 0 when inactive. Warm up shaders for hidden areas at load.

## Leak test (must pass)
Start character A → play → quit → start B → play → quit → Continue A. Check: no leftover meshes (`scene.children.length` stable), labels restored, HUD classes cleared, no errors, save intact.
