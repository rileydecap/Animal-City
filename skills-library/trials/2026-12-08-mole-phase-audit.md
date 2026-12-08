# Trial 1: phase-end audit of the mole journey (Dec 8, 2026)

Producer dispatched 4 read-only reviewers in parallel (qa-tester, fun-reviewer, art-director, performance-engineer) against HEAD ee0c82c, plus 1 builder (economy-designer, worktree). Each followed its agent file and skills, used the shared preview server, and returned a report in the template.

## Result
- All 4 reviewers completed in 8–14 min each, independently, with screenshots and file:line findings. No repo edits by reviewers. The builder dispatch failed: worktree isolation is not permitted in this environment (fallback: builders work on a branch in the main checkout, one at a time, or in separate folders).
- Findings were complementary, not duplicated: QA found 0 P1 / 5 P3 state bugs; fun found the empty first minute and no humour; art found the mole reads as a black ball from behind and the burrow rooms look empty; perf found the market pop-up recompiles ~155 shaders and the harbour is 4x over the draw-call budget.

## Triage (producer) → board for the build thread (Animal City is paused; these are queued, not built)
P1: market pop-up recompile (warm with surface on, fixed light pool) · first 8 m dig has no reward (worm in 10 s, dig feedback) · mole silhouette from behind (sheen rim, camera angle) · harbour/market draw calls (merge statics, 1 cascade on medium).
P2: burrow rooms lighting/props · mole voice lines · hunger frozen in tutorial · sewer entry compile · save RLE for carved cells · market cloth/apples · compass label clipping.
P3: cart position after quit mid-ride · ending lost on pause · Duke goal text · stale goal after plans · per-frame allocations.
Full reports: reviewer hand-backs in the thread; screenshots in /tmp (ephemeral).

## Retro (process fixes made to the library)
1. Template vs agent asks mismatched → review template now has optional "Real life / technique" column and the rubric slot.
2. Agents named skills without paths → agent files now say skills live in `.claude/skills/<name>/SKILL.md`.
3. Play driver lost output when killed by timeout → headless-playtest now streams to a log file and has a reload step.
4. Testers wasted runs reaching states → debug-tools-hooks stresses `cheats.teleport(name)`, `skipStep()`, `hudText()`, `shot(name)` helpers; QA must ask the producer for missing hooks as a ticket.
5. Lights at intensity 0 still cost fragment work; surface/mode switches drive recompiles → added to lighting and shader-warmup skills.
6. Worktree isolation may be denied → playbook fallback.
