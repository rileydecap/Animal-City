---
name: qa-bug-hunt
description: Systematically hunt bugs in a game build - state-transition matrix (start/pause/quit/continue/switch), save/reload at every step, edge inputs, soft-lock search, phone layouts, and a bug report format other agents can fix from.
---
# QA bug hunt

## The transition matrix (where most game bugs live)
For each mode/area: enter, leave, pause inside, open each menu inside, quit to title inside, reload the page inside, switch character after, die/fail inside, buy an upgrade inside. Check for: stuck input, wrong labels, leftover meshes/lights, camera in the wrong place, timers still running, music/ambience wrong, duplicate listeners (actions firing twice).

## Save/reload pass
At every story step: autosave → reload → Continue. Goal text, NPC positions, props, money and items must match. Load the old saves in `tests/saves/`.

## Soft-lock search
For every step that needs something (money, item, NPC, area access): can the player end up without it? What if they spend all coins first? What if they leave the area mid-step? Every soft-lock is a P1.

## Edge input
Spam the action button, hold every button at once, steer into walls at max speed, pause during transitions, background the tab mid-save (visibilitychange), rotate to landscape and back, resize to 360x640.

## Phone layout
Screenshots of every screen and the busiest HUD moment at 360x640 and 390x844: overlap, clipping, text too small, buttons under thumbs covering the character.

## Report format (one per bug)
```
[P1|P2|P3] Title in plain words
Where: file:line (best guess) | Mode/step
Repro: numbered steps or steps.json snippet
Expected / Actual
Evidence: screenshot path, logged state, console error
Fix idea: one or two lines
```
P1 = crash, soft-lock, save loss, can't progress. P2 = wrong behaviour players will notice. P3 = polish.

## Output
A prioritised list, P1s first, with at most ~15 items; note what was tested and passed so the next pass doesn't repeat it.
