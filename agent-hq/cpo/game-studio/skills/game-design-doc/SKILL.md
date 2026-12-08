---
name: game-design-doc
description: Write a game design document agents can build from - pitch, pillars and non-goals, core loop, characters and their verbs, economy, progression, story chapters, world, controls per device, UI, save system, tech and quality targets, and phased milestones with acceptance checks.
---
# Game design document

Write it as a living doc (Claude Doc or `docs/DESIGN.md` with a pointer to the live copy). Short sentences, tables, numbers. Every section answers "what do we build and how do we know it's done?"

## Sections
1. **Pitch**: one paragraph + one-line hook. Genre, feel ("a nature documentary that turned into a caper"), audience (age), platform and test device, session length.
2. **Pillars** (3–5 rules every feature is checked against) and **What we will NOT do** (combat, grind walls, cruelty, copying other games...).
3. **Start of game**: opening shot, choose/name screens, save slots, Continue.
4. **Core loop** per playable character: verb → job → reward → spend → growth, with target times.
5. **Characters**: each playable character's verb, earn loop, difficulty; cast list with want/quirk/voice.
6. **Controls** per device (touch portrait, keyboard/mouse, gamepad) in a table.
7. **Economy**: currencies, faucets/sinks table with per-minute values per chapter, price curve, materials, shared market.
8. **Progression**: upgrade grid tables (track × tier, cost, gate, effect), trust/reputation levels.
9. **Story**: chapters (title, one-line promise, steps, set piece, ending).
10. **World**: districts, landmarks, scale metrics, time of day and weather.
11. **UI/HUD**: elements, screens, style.
12. **Save system**: shape, autosave triggers, slots.
13. **Audio**: ambience, SFX list, music direction.
14. **Tech and quality bar**: engine/stack, presets, performance budget, "near-photoreal" defined with references.
15. **Phases and milestones**: Phase 0 graphics slice → Phase 1 vertical slice → ...; each milestone with acceptance checks (testable sentences) and the review gate.
16. **Open questions** for the owner (only the ones that change the goal).

## Rules
- Numbers over adjectives ("glide ≈ 11 m/s", "first upgrade by minute 4").
- Each feature traces to a pillar.
- Keep the owner's overrides (test device, budget rules) in CLAUDE.md, quoted with a date.
- When the doc and the build disagree, update one of them the same day.
