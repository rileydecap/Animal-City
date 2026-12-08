---
name: accessibility-settings
description: Settings and accessibility every game should ship - graphics quality, volume buses, text size, reduce motion, colour-blind-safe cues, hold-vs-toggle, left-handed layout, subtitles for speech, and persistent preferences.
---
# Accessibility and settings

## Settings screen (one level, from title and pause)
- Graphics: Auto / Low / Medium / High / Ultra (+ note "some changes apply after reload").
- Audio: master, music, effects, ambience sliders; mute.
- Text size: normal / large (scale the UI root font-size).
- Reduce motion: no camera roll, shake, FOV punch, screen flashes; slower transitions.
- Controls: hold ↔ toggle for held buttons; swap sides (left-handed layout); stick sensitivity; invert vertical.
- Assist: slower game speed (0.8×), always-visible vision cones/markers, skip race (after 3 fails).

## Defaults that help everyone
- Never rely on colour alone: icons + text (locked tiers say *why*).
- Contrast ≥ 4.5:1 for HUD text (glass panels + text shadow).
- Every speech line visible as text; no audio-only information.
- Tap targets ≥ 44 px; no precise multi-touch requirements.
- Pause anywhere, including during cutscenes.

## Persistence
`localStorage` key per setting (try/catch), applied at boot before the first frame. Settings are per device, not per save.
