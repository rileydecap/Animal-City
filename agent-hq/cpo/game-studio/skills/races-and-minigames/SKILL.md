---
name: races-and-minigames
description: Build short skill challenges inside a bigger game - checkpoint races with rivals, timed deliveries, chases and escapes, catch/collect challenges - with countdowns, rubber-banding, instant retry, rewards and leaderboards of personal bests.
---
# Races and minigames

## Shared frame
States: `off → intro → countdown(3,2,1) → on → done(win|lose)`. On `on`, the HUD shows only what matters (time, next checkpoint, position). On lose: one-tap instant retry from the start, never a long walk back.

## Checkpoint race
- Points along a route that shows off the world (low under a bridge, through the market, up a tower).
- Ring meshes (torus, additive): next = bright accent, later = dim blue, passed = fade out. Radius generous (3 m for flying).
- Missed ring → arrow on the compass back to it, no reset.
- Rival on a spline (CatmullRom through the ring points + offsets), speed profile, rubber-banding (`npc-behaviour-ai`), taunts at rings.
- Finish: land/stop at a target spot to make the ending a skill moment.

## Timed delivery
Distance-based time limit with 30% slack on first try; bonus for early; partial pay when late (never zero).

## Chase / escape
Pursuers with catch radius; "lose them" by distance or by breaking line of sight; caught = drop some loot and respawn nearby.

## Collect challenge
N items spawned along a path; combo timer between pickups; best combo saved.

## Rewards and replay
Coins + a story flag first time; smaller coins on replay; personal best (time) saved in `story` and shown at start ("Best 1:12"). Medals at 3 thresholds give reasons to retry.

## Tuning
Play-test with a scripted bot that follows the ring spline at the player's typical speed; first-try success rate should be ~70% for story races. A human tester should win on the 1st–3rd try.
