---
name: crew-and-delegation
description: The worker-to-boss arc - hireable crew with stats and traits, routes/jobs that pay per play-time shift, wages and happiness, small rescue events, capacity from base upgrades, and showing the crew in the world without simulating them fully.
---
# Crew and delegation (worker → boss)

## Data
```ts
interface CrewMember { id; name; speed; care; stamina /*1..5 stars*/; trait; wage; happy /*0..100*/; route; variant; fresh? }
```
- Candidates generated from a seed (deterministic per board refresh) so the hiring board doesn't reroll on reload.
- Traits with a one-line effect (Steady: never needs rescue; Showoff: +earnings; Thrifty: lower wage; Hungry: eats stock at payday).
- **Wage derived from expected earnings** (≈ 55% of a day's income on the base route) → better workers cost more automatically.

## Simulation
- Shifts on **play time**: `shift = floor(playtime / SHIFT)`; when it advances, pay out for each shift elapsed (cap catch-up). No wall-clock, so pausing pauses work and nothing can be exploited.
- Earnings per shift = route base × stars × upgrade multiplier × mood factor × time-of-day bonuses.
- Happiness drifts by route difficulty, rises with pay and upgrades, falls when unpaid; below 30 they underperform, below 10 they quit with a warning first.
- Guarantee something on the first shift so the first wait never pays nothing.
- Occasional trouble events (stuck on a roof, caught by a gull) become short rescue missions with a marker — the boss still gets to play.

## Capacity and progression
Crew slots come from base upgrades (3 → 6 → 12). Crew track upgrades multiply earnings, reduce trouble, raise stars. Delegated income should reach 30–50% of active income in the boss stage.

## In the world
Spawn a few crew visibly near the player (route circles at altitude, workers in the base) with cheap LOD models — the player must *see* their business grow. Payday: a summary card (earned, wages, net, mood changes).

## UI
Crew screen: list with portrait/variant, stars, trait, mood face, route dropdown (with reasons a route is locked: "needs 3 stamina stars"), fire button with confirm. Hiring board: 3 candidates, refreshes daily.
