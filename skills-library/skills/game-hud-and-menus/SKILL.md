---
name: game-hud-and-menus
description: Design and build a clean, phone-first HTML/CSS game UI over a WebGL canvas - goal line, currency, meters, compass, world-anchored speech bubbles, toasts and banners, title/choose/name/pause/shop screens, glass panels, and safe-area layout that never covers the action.
---
# HUD and menus (HTML over canvas)

DOM UI over the canvas is faster to build, sharper text, accessible, and fine for performance if you avoid per-frame layout thrash.

## Principles
- **The next goal is always on screen** (one short line, top centre). A first-time player knows what to do within 60 s.
- Everything else fades when unchanged (coins, meters) and pops when it changes.
- Menus at most two levels deep. One primary button per screen.
- Glass panels: `background: rgba(14,18,22,0.38); backdrop-filter: blur(14px) saturate(1.2); border: 1px solid rgba(255,255,255,0.14); border-radius: 16px;` Text shadow for legibility over bright skies.
- One accent colour per playable character (CSS var `--accent`), swapped by a `body.<character>` class.

## HUD elements
- Goal line (`goal(text, flash)`), currency counter that counts up toward the target value, today's earnings, progress bar (trust/reputation) with level name.
- Stamina ring: SVG circle with `stroke-dasharray` — update only when the value changed by > 1%.
- Compass strip: ticks every 30°, a marker for the current target with a label; position = heading difference mapped to px.
- World-anchored bubbles: project a `Vector3` with `camera` to screen each frame (`v.project(camera)` → `(x+1)/2*w`), hide when behind the camera, clamp to the screen edges, fade after `life` seconds. Pool the elements.
- Pay popup ("+42 Coins · tip: a cookie"), banners for chapters/level-ups (title + subtitle, 3 s), toasts for small events (queue them; never stack more than 2).

## Screens
Title (Continue / New / Settings), Choose character (cards with locked silhouettes "Coming later"), Name (text box + dice for a random funny name + Confirm), Pause (Resume / Journal / Upgrades / Settings / Quit), Shop/Upgrades grid (cards: name, what it does in one line, cost, blocker reason when locked). Render each as a `.screen` with `data-a` buttons and one delegated click handler.

## Layout for phones
- `padding-top: calc(var(--safe-top) + 8px)`; bottom controls above `--safe-bottom`.
- Font ≥ 15 px body, 13 px minimum for labels; tap targets ≥ 44 px.
- At 360x640 the goal line wraps to 2 lines max; long names ellipsize.
- Keep the centre 60% of the screen free during play.

## Performance
Batch DOM writes once per frame; only write `textContent` when the string changed; animate with `transform`/`opacity`; no layout reads (`getBoundingClientRect`) inside the frame loop.

## Accessibility and settings
aria-labels on icon buttons, volume slider, graphics quality (auto/low/medium/high/ultra), reduce-motion toggle (disables camera roll and shake), text size. See `accessibility-settings`.

## Test
Screenshots at 390x844 and 360x640 of every screen and of the HUD in its busiest moment (bubble + toast + banner + action button). Nothing may overlap or clip.
