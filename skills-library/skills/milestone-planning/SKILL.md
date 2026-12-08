---
name: milestone-planning
description: Break a game phase into milestones and tickets that agents can execute in parallel - vertical slices, acceptance checks, dependencies, ownership by role, a phase doc with a running log, and rules for scope cuts when time runs short.
---
# Milestone planning

## Phase doc (`docs/PHASE<N>.md`)
```
# Phase N: <name>
Goal (one sentence) · Owner's quality bar · Out of scope
## Milestones
### M1 <name> — the smallest playable slice of the phase
Acceptance: testable sentences ("From New, a player sells a first find to Biscuit within 3 minutes")
Tickets: [role] description (files) — depends on
### M2 ...
## Log
<date> M1 built (hash) · gate: qa+fun+visual · fixed 7, deferred 3 (T-12, T-13), rejected 1 (why)
```

## Slicing rules
- Every milestone is **playable end to end** and publishable. Build thin across all systems, then thicken.
- M1 = core verb + the first reward. Later milestones add areas, NPCs, upgrades, chapters, set pieces, ending.
- 3–6 milestones per phase; each ~1 working session of an agent team.

## Tickets
One role, one outcome, ≤ ~400 lines of change, explicit files, acceptance check, dependency list. Tag the skills to use. Example: `[gameplay] Rail cart fast travel between burrow and sewer (src/mole/) — accept: ride starts from the cart, ends inside the sewer, camera follows, buttons hidden; skills: add-playable-character, camera-rigs`.

## Parallelism
Tickets that touch different folders run in parallel (worktrees). Shared files (game.ts, save.ts, style.css) — one owner per milestone, others send requests.

## Scope cuts
When behind: cut breadth (fewer NPCs, one area) before quality (never ship a step that fails the gate). Log every cut in the phase doc so it can come back.

## Owner contact
Bring only goal-changing questions to the owner; decide everything else, log the decision with a reason.
