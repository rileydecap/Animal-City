---
name: stealth-detection
description: Stealth gameplay that is readable and fair - vision cones with line of sight, noise from movement and surfaces, suspicion meters with clear UI, hiding spots, guard/human search states, and non-violent consequences.
---
# Stealth and detection

## Perception
- **Sight**: in range (6–12 m), within half-angle (45–60°), line of sight clear (ray vs solids), modified by light level at the player (dark ×0.4) and player posture (sneak ×0.6, hidden 0).
- **Hearing**: each action emits noise radius (walk 2 m, run 6 m, knock over item 10 m, squeaky floor tile 4 m); guards inside the radius turn toward the source.
- Recompute perception at 10 Hz, not every frame.

## Suspicion meter
Per watcher 0..1: rises at `rate × visibility` (closer = faster), decays when unseen after a 1 s grace. Thresholds: 0.3 curious (look toward, "Hm?"), 0.7 search (walk to last known), 1.0 caught.

## Readability (non-negotiable)
- Meter above the watcher's head (eye icon filling), colour white → yellow → red.
- Edge-of-screen arrow for off-screen watchers.
- Vision cones optionally visible (ground decal) as an assist setting.
- Distinct audio cue at each threshold.

## States for humans/guards
`routine (patrol/chores) → curious → search (timer 8–15 s) → chase → give up → routine`. Routines are a schedule by time of day (cook at 18:00, TV at 20:00), which is also the puzzle.

## Player tools
Hiding spots (under sofa, behind curtain), distractions (knock a cup to pull attention), disguise-by-behaviour (a dog acting cute resets suspicion when seen at low suspicion).

## Consequences (all-ages)
Caught = chased off / put outside / item confiscated, respawn at the door with a funny line. Never hurt, never lose everything.

## Tuning
Log suspicion over time in scripted runs. A careful player should never be caught unfairly; a reckless one within ~10 s.
