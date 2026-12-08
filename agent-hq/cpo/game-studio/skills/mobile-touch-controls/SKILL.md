---
name: mobile-touch-controls
description: Touch-first controls for phone games (portrait) unified with keyboard, mouse and gamepad - floating virtual stick, hold buttons with pointer capture, contextual action button, relabelling per mode, iOS quirks, and a single InputState the game reads.
---
# Mobile touch controls + unified input

## One state, many devices
```ts
interface InputState { steerX: number; steerY: number; primary: boolean; secondary: boolean; action: boolean /*edge*/; pause: boolean /*edge*/; usingTouch: boolean }
```
`input.update()` once per frame merges keyboard, stick, buttons and gamepads, clamps to −1..1, and clears edge-triggered flags. Gameplay only ever reads `input.state`.

## Layout (portrait iPhone)
- **Floating stick**: a touch starting on the left ~55% of the screen spawns the stick under the finger (120 px base, 54 px radius). If the finger goes beyond the radius, drag the origin along so the stick never sticks at the rim.
- **Primary hold button** bottom-right (≥ 72 px), **secondary** above it, **contextual action** button that appears with a verb ("Pick up Pip", "Sell", "Dig here") only when relevant.
- **Pause/menu** top-left or top-right, away from thumbs.
- Respect `env(safe-area-inset-bottom/top)` for the home indicator and notch.
- Test at 360x640 (smallest) and 390x844: no overlap with the HUD, buttons reachable with one thumb.

## Pointer handling that works on iOS
```ts
btn.addEventListener('pointerdown', e => { e.preventDefault(); btn.setPointerCapture(e.pointerId); set(true); btn.classList.add('on'); });
const up = () => { set(false); btn.classList.remove('on'); };
btn.addEventListener('pointerup', up); btn.addEventListener('pointercancel', up); btn.addEventListener('lostpointercapture', up);
```
- Track the stick by `pointerId`; other fingers press buttons simultaneously.
- CSS: `touch-action: none` on the canvas and controls, `user-select: none`, `-webkit-touch-callout: none`, no `:hover`-only affordances.
- `matchMedia('(pointer: coarse)')` → show touch UI at start; a keydown hides it (`body.touch` class toggles).
- iOS double-tap zoom and rubber-banding: viewport `user-scalable=no` + `overflow: hidden` on html/body.
- Audio unlock and fullscreen requests must happen inside a user gesture (first tap).

## Keyboard / gamepad mapping
WASD/arrows steer, Space primary, Shift secondary, E/Enter action, Esc/P pause. Gamepad: left stick with 0.15 deadzone, A = primary, RT = secondary, X = action (edge-detect with a stored previous state), Start = pause. Clear held keys on `blur`.

## Per-mode relabelling
`setLabels('Dig', 'Sense')`, `setPressed('secondary', true)` for toggles, `setAction(label|null)`. Restore labels on exit. Hide buttons a mode doesn't use with a `body.<mode>` class in CSS, not by rebuilding DOM.

## Feel
- Casual default: stick up = climb/forward (no inverted Y unless a setting).
- Visual press state (`.on` scale 0.94, brighter) and optional `navigator.vibrate?.(10)` on Android (iOS ignores it).
- Don't require holding two buttons and steering at once on a phone.

## Testing headlessly
Set internal flags from the test (`input.primaryTouch = true`, `input.keys.add('KeyA')`, `input.actionQueued = true`) rather than synthesising touches; and once per milestone do a real `page.touchscreen.tap` on each button to prove the DOM wiring.
