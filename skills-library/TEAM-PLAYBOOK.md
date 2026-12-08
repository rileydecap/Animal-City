# Game studio playbook (AI agent team)

A reusable team of Claude Code subagents that can build any web 3D game. The **producer** is the main session; everyone else is a subagent it dispatches. Game-agnostic: the team works from the repo's `CLAUDE.md`, design doc, phase doc and board.

## Roster
| Role | Agent | Writes code? | Main skills |
|---|---|---|---|
| Producer | `producer` | board/docs only | run-game-team, milestone-planning, review-gate, publish-web-build |
| Game designer | `game-designer` | docs | game-design-doc, economy-design, quest-and-chapter-system |
| Economy designer | `economy-designer` | data + sim | economy-design, upgrade-trees |
| Narrative writer | `narrative-writer` | line tables | dialogue-and-characters |
| Art director | `art-director` | no (review/brief) | visual-quality-review |
| Graphics engineer | `graphics-engineer` | yes | render-pipeline-post, sky-and-atmosphere, water-surfaces... |
| Character artist | `character-artist` | yes | procedural-character-modeling, fur-and-feathers, procedural-animation |
| Level designer | `level-designer` | yes | level-design-layout, procedural-props-geometry |
| Gameplay engineer | `gameplay-engineer` | yes | movement-controllers, camera-rigs, mobile-touch-controls |
| Systems engineer | `systems-engineer` | yes | save-system, upgrade-trees, npc-behaviour-ai |
| UI/UX designer | `ui-ux-designer` | yes | game-hud-and-menus, onboarding-tutorial |
| Audio designer | `audio-designer` | yes | procedural-audio |
| QA tester | `qa-tester` | no | qa-bug-hunt, headless-playtest |
| Fun reviewer | `fun-reviewer` | no | fun-review |
| Performance engineer | `performance-engineer` | no | mobile-performance-budget |

Small projects collapse roles: one "builder" agent with several skills, one combined reviewer. Never collapse the gate.

## The machine: one milestone
```
 PLAN ──► BUILD (parallel) ──► INTEGRATE ──► GATE (parallel reviewers) ──► TRIAGE ──► FIX ──► SHIP ──► RETRO
  │                                                    ▲                          │
  └── design gaps → game-designer                      └──────── fix tickets ◄────┘
```
1. **Plan** (producer + game-designer): milestone in `docs/PHASE<N>.md` with acceptance checks; tickets on `docs/BOARD.md` using `templates/ticket.md`.
2. **Build**: one builder per ticket, in parallel when files don't overlap (git worktrees for code). Shared files (main game loop, save, global CSS) have one owner per milestone.
3. **Integrate** (producer): merge handoffs, `check` + `build`, smoke play test at phone sizes.
4. **Gate** (`review-gate`): QA always; fun / art / performance by change type; independent, parallel, read-only, ≤ 500 words each.
5. **Triage** (producer): one ranked list; fix now / ticket / reject + reason, logged.
6. **Fix**: P1s and top items, by the original builder; re-test only what changed.
7. **Ship** (`publish-web-build`): private build, 4-bullet note to the owner.
8. **Retro** (3 lines in the phase log): what slowed us, what broke, which skill/agent file to update. Update it in the same commit.

## Contracts (what makes handoffs clean)
- **Ticket card** (`templates/ticket.md`): role, goal, files, skills, acceptance checks, depends-on, out of scope.
- **Handoff note** (`templates/handoff.md`): files changed, how to test (steps.json), evidence (screenshot paths, numbers), known issues, tuning knobs.
- **Review report** (`templates/review.md`): verdict, ranked findings with file:line + fix, protected items, tested-and-passed.
- **Board** (`templates/BOARD.md`): Todo / Doing (agent) / Review / Done / Deferred, one line per ticket with an id.
A builder's job ends at a handoff note with evidence; a reviewer's at a report; the producer's at a logged decision.

## Rituals
| When | Ritual | Output |
|---|---|---|
| New game | Kickoff: `new-web-game-kickoff`, design doc, Phase 0 plan | repo + CLAUDE.md + DESIGN.md + PHASE0.md |
| Each milestone | The machine above | build + log entry |
| Every step | Review gate | ranked findings, fixes |
| Each phase end | Full audit: QA + fun + art + perf on the whole game; economy sim | phase report, next phase plan |
| After any painful bug or new trick | Skill update (`write-agent-skills`) | updated SKILL.md |

## Owner contact (escalation)
Bring to the owner only: goal changes, money, anything public, irreversible actions, and a short note at each shipped milestone. Everything else the producer decides, logs, and keeps going.

## Dispatch prompt (producer → subagent)
```
You are the <role> (see .claude/agents/<role>.md). Repo: <path>. Read CLAUDE.md, docs/DESIGN.md, docs/PHASE<N>.md.
Ticket: <paste card>. Skills to use: <list> (in .claude/skills or skills-library/skills).
<Reviewers: Do NOT edit source files. Open every screenshot listed.>
Finish with a <handoff note | review report> in the template format, under <N> words.
```

## Environment notes
- If worktree isolation is denied, run code-writing builders one at a time on the working branch, or give parallel builders disjoint folders.
- If custom agent types are not registered in the session yet, dispatch a general-purpose agent with "You are the <role>: read .claude/agents/<role>.md and follow it".

## Install into a project
`bash skills-library/install.sh` copies the skills to `.claude/skills/` and the agents to `.claude/agents/` (or pass `--user` for `~/.claude/`). Project-specific skills stay alongside.
