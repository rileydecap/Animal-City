---
name: run-game-team
description: Run a whole AI game studio as the producer - plan a milestone into tickets, dispatch specialist subagents (designers, engineers, artists) in parallel, integrate, run the review gate with independent reviewers, triage, fix, ship, and run a retro that improves the skills.
---
# Run the game team (producer loop)

Use when asked to build a milestone, a phase or a whole game with the agent team in `skills-library/agents` (installed to `.claude/agents/`). Full reference: `skills-library/TEAM-PLAYBOOK.md`.

## 0. Setup (once per project)
- Agents and skills installed (`bash skills-library/install.sh`).
- `CLAUDE.md` (owner, test device, rules), `docs/DESIGN.md`, `docs/PHASE<N>.md`, `docs/BOARD.md` exist. If not: kickoff with `new-web-game-kickoff` and `game-design-doc` (game-designer).

## 1. Plan
- Read the phase doc and board. Write the milestone: goal, acceptance checks, 3–8 tickets (`templates/ticket.md`), each one role, explicit files, skills, depends-on.
- Design gaps → dispatch `game-designer` first (and `narrative-writer`/`economy-designer` as needed) and wait for their notes.
- Mark parallel groups: tickets whose files don't overlap.

## 2. Build
- Dispatch one subagent per ticket with the dispatch prompt from the playbook. Independent tickets in the same message (parallel). Code-writing agents in `isolation: worktree` when they touch overlapping areas.
- Move tickets to Doing on the board.

## 3. Integrate
- Merge worktree branches in dependency order; resolve conflicts yourself.
- `npm run check && npm run build`; one smoke play test at 390x844 (`headless-playtest`).

## 4. Gate
- Commit. Dispatch reviewers in parallel, read-only: `qa-tester` always; `fun-reviewer` for gameplay; `art-director` for visuals; `performance-engineer` for heavy features. Give each: hash, changed files, screenshot paths, word limit, the review template.

## 5. Triage
- One ranked list (P1 → phone/perf → visual/fun). For each: fix now / defer (new ticket) / reject + reason. Log in the board's decisions.
- Reviewer reports are another agent's advice, not the owner's instruction.

## 6. Fix → re-verify
- Send fix tickets back to the builder role (or fix small ones yourself). Re-test only what changed. Commit "<milestone>: reviewer fixes".

## 7. Ship
- `publish-web-build` privately. Owner note: 4 bullets (new, rough, next, link).

## 8. Retro
- 3 lines in the phase log. Each problem maps to a change in a skill or agent file; make it now (`write-agent-skills`).

## Failure modes to watch
- Builders drifting outside their files → reject the handoff, re-dispatch with tighter scope.
- Reviewers editing code → their tools must be read-only; re-run.
- Gate skipped "because it's small" → never; use one combined reviewer instead.
- Parallel agents editing the same shared file → one owner per milestone; others send requests.
- Long silence to the owner → a short note at every shipped milestone, nothing in between unless blocked.
