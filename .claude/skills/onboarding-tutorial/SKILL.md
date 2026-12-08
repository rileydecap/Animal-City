---
name: onboarding-tutorial
description: Teach a game in the first 60 seconds without a manual - contextual prompts tied to the next action, learn-by-doing steps saved in the journey, ghost hints for touch, failure-proof first tasks, and how to verify a new player understands.
---
# Onboarding

## Rules
- Player is **doing something within 10 s** of pressing New.
- One instruction at a time, as the goal line plus a short hint near the control ("Hold Flap to climb").
- Steps advance when the player does the thing, never on a timer.
- The first task cannot fail (or failing is funny and instant to retry).
- No text walls; no more than 3 tutorial steps before the first reward.

## Pattern
```ts
tutorial: number  // in the journey; 0..n steps, 99 = done
const STEPS = [
  { goal: 'Hold Flap to take off', hint: '.flap', done: () => flight.mode === 'flying' },
  { goal: 'Steer toward the beacon', hint: 'stick', done: () => near(beacon, 8) },
  { goal: 'Land on the pier', hint: null, done: () => flight.mode === 'perched' },
];
```
Hints: a pulsing ring on the button, a ghost finger drawing the stick motion for touch, key glyphs for keyboard (based on `usingTouch`).

## First reward fast
First coins within 2 minutes; first upgrade affordable within 5. A banner names the core loop once it's been done ("That's Pelican Air: pick up, fly, get paid.").

## Second-character onboarding
Each playable character gets its own 3-step intro teaching only what's new (dig, sense), reusing shared knowledge.

## Returning players
Continue drops into play with the goal line visible; Journal summarises where they are.

## Verify
A "fresh eyes" play test: an agent with no context plays from New using only on-screen text, reporting every moment it wasn't sure what to do. Also time-to-first-reward from logs.
