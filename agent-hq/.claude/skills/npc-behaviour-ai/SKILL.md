---
name: npc-behaviour-ai
description: Believable NPCs and animals with small state machines - ambient life (wander, idle, flee, flock), passengers and customers with moods, rivals on splines with rubber-banding, guards with perception, crowds with LOD, and update budgets for phones.
---
# NPC behaviour

## Pattern: a tiny state machine per NPC
```ts
type S = 'idle' | 'wander' | 'approach' | 'talk' | 'flee' | 'follow';
update(dt) {
  this.t -= dt;
  switch (this.s) {
    case 'idle':   if (this.t < 0) this.go('wander', rand(4, 9)); if (playerNear(3) && scared) this.go('flee', 2); break;
    case 'wander': steerTo(this.target, 0.8); if (arrived || this.t < 0) this.go('idle', rand(2, 6)); break;
    ...
  }
  this.model.pose.walk = damp(this.model.pose.walk, speed / maxSpeed, 6, dt);
}
```
Timers with random ranges make crowds feel alive instead of synchronised.

## Steering basics
Seek/arrive (slow within r), flee, wander (target jitters on a circle ahead), separation from neighbours (flocks, crowds), avoid solids by probing 1 m ahead. Turn rate limits per species.

## Ambient life (cheap, big payoff)
Gulls circling on noise-driven paths, pigeons pecking and scattering when the player comes near, rats darting between hides, fish schools under the pier, humans walking sidewalks on lane splines. Each set pooled; far ones update at 5–10 Hz; invisible ones not at all.

## Characters with moods
Passengers/customers: `likesThrills`, `tipMul`, mood 0..1 that reacts to events (bump −0.2, smooth +0.05/s, dive +0.3 for thrill-lovers / −0.3 for others), lines per reaction with cooldowns. Mood drives the tip and their exit line.

## Rivals
Follow a spline of race points at a speed profile; rubber-band (×0.85 if > 15 m ahead, ×1.15 if > 25 m behind); taunt lines at checkpoints. Rivals should lose by a small margin when the player flies well.

## Guards / detection (stealth)
Vision cone (angle, range, needs line of sight), hearing radius scaled by player noise, suspicion meter 0..1 that rises in view and decays out of it; states patrol → suspicious (look toward) → search (go to last seen) → chase → give up. See `stealth-detection`.

## Delegated workers (crew)
Abstract them: simulate income per play-time shift in data; only spawn visible flyers/workers near the player for flavour (see `crew-and-delegation`).

## Performance budget
- Update near NPCs every frame, mid 10 Hz, far 2 Hz, hidden 0.
- No allocation in update loops (scratch vectors).
- Share models: one materials set per species; distant ones with fewer shells/no shadows; cap counts per preset.

## Personality > intelligence
Players remember NPCs for lines, quirks and reactions, not pathfinding. Give every named NPC a want, a quirk and 3 signature lines (see `dialogue-and-characters`).
