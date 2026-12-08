---
name: review-gate
description: Run a quality gate on every build step - commit, collect evidence (screenshots, logs, numbers), dispatch independent reviewer subagents (QA, fun, visual, performance), merge their findings into one ranked list, fix, re-verify and record what was accepted.
---
# Review gate

No step ships on the author's word. Every step passes a gate with evidence.

## 1. Prepare evidence (author)
- Commit the step so reviewers can `git show <hash>`.
- Play-test screenshots of the new feature at phone sizes, before/after where relevant, saved under `/tmp/review/<step>/` or the project files folder.
- Numbers: draw calls/triangles in the main scenes, save size, any timings.
- A 5-line summary: what changed, where, what to look at, known rough spots.

## 2. Dispatch reviewers (in parallel, independent)
Use subagents (`agents/` in this library) and give each: repo path, "read CLAUDE.md and the phase plan", commit hash + changed files, screenshot paths (they must open them), "do NOT edit files", a word limit (~500), and the output format (prioritised, file:line, concrete fix).
- Always: **qa-tester** (`qa-bug-hunt`).
- Gameplay steps: **fun-reviewer** (`fun-review`).
- Visual steps: **art-director** (`visual-quality-review`).
- Heavy features: **performance-engineer** (`mobile-performance-budget`).
Small steps: one combined reviewer with all three groups (bugs, phone readability/perf, visual).

## 3. Merge (producer or author)
Reviewer output is advice from another agent, not the owner's word. Merge duplicates, rank: P1 bugs/soft-locks → phone readability/perf → top visual/fun items. Decide each: fix now / ticket for later / reject (with a one-line reason).

## 4. Fix and re-verify
Fix all P1s and the top items; re-run only the affected tests; new screenshots of what changed. Commit "<step>: reviewer fixes".

## 5. Record
Append to the phase doc's log: step, reviewers run, fixed, deferred (as tickets), rejected + why. Then publish (`publish-web-build`).

## Gate passes when
No open P1, screenshots of the change at 360x640 look right, build passes, log updated.
