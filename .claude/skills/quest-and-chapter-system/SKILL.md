---
name: quest-and-chapter-system
description: Story chapters and quests as small step machines stored in save flags - always-visible goals, triggers by place/event, scripted NPC beats, race/heist set pieces, reload safety, and guidance (compass and beacons) so players never get lost.
---
# Quests and chapters

## Structure
- `CHAPTERS = [{ n, title, sub }]` with a one-line promise each ("A rival rules the harbour sky. Show him who flies best.").
- Each chapter is a **step machine** stored as a number in `journey.story.c<N>` (0 = not started, 1..k = steps, 99 = done). Small numbers save tiny and migrate trivially.
- A `Story` class per character with `update(dt)`, `onEvent(e)` (delivered, sold, landed, bought, entered area) and `goalText()`.

```ts
update(dt) {
  switch (s.c2 ?? 0) {
    case 0: if (trustLevel(j.trust) >= 2) { s.c2 = 1; ui.banner('Chapter 2', CHAPTERS[1].sub); spawnRival(); } break;
    case 1: if (near(rival, 6)) { talk(RIVAL_INTRO); s.c2 = 2; } break;
    case 2: /* race */ ...
  }
  ui.goal(this.goalText());   // ALWAYS one clear next step
}
```

## Rules
- **The goal line always says what to do next** in ≤ 8 words with a place name, and the compass points there.
- Steps advance on *events*, not timers, except deliberate pacing beats.
- Every step must be **reload-safe**: on load, rebuild NPC positions, props and world changes from the step number (no hidden in-memory state).
- Never soft-lock: if a step needs an item, money or an NPC, check it can always be obtained; add a fallback ("Biscuit will lend you 50 coins").
- Gate chapter starts on progress (trust/rep) *and* give the player a short breather between chapters.
- Mix step types: talk, deliver, race, build, heist/escape, choice with two outcomes (buy out vs sabotage).

## Set pieces
- Races: checkpoint rings with next/later colours, countdown, rival AI on a spline with rubber-banding (slower when ahead by > 15 m, faster when behind), lose = retry immediately.
- Chases/escapes: pursuers with a catch radius and a "lose them" distance; getting caught resets to a nearby safe point, never game over.
- Set-piece cameras: short close-ups at beats, skippable.

## Guidance
Beacon (light column + ground ring) at the destination, compass marker with a label, NPC speech bubbles that face the camera. When the target is in another area, the compass points to the area entrance ("Sewer").

## Journal
Pause → Journal lists chapter title, done steps (✓), current step, and regulars/NPCs met. Players who return after a week must understand where they are in 10 s.

## Testing
Play-test each chapter with teleports and forced flags (`story.c2 = 3`), then reload mid-step and check the goal, NPCs and props are right. Check every step's goal text at 360x640.
