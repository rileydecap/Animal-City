---
name: write-agent-skills
description: Capture what an agent learned into reusable Claude Code skills and subagent definitions - when to write one, file layout, frontmatter, writing triggers that fire, worked examples from real code, gotchas, and keeping a library current.
---
# Writing skills for future agents

## When
- A procedure took more than one attempt to get right.
- You hit a gotcha that cost > 15 minutes.
- A milestone finished: what would the next agent need to repeat it in half the time?

## Layout
`.claude/skills/<kebab-name>/SKILL.md` (project) or a shared library folder that gets copied there / to `~/.claude/skills/`. Optional `scripts/`, `references/` next to it for long material.

## Frontmatter
```yaml
---
name: kebab-name
description: One sentence starting with the job ("Add...", "Build...", "Check..."): what it covers and when to use it. Specific nouns help it trigger.
---
```

## Body
1. One-paragraph purpose (when, and the goal).
2. The recipe: numbered steps or code skeletons with real numbers (from working code, not guesses).
3. Gotchas: each one line, the symptom and the fix.
4. Checks: how to know it worked (screenshots, numbers).
Keep it under ~150 lines; move reference tables to `references/`.

## Game-specific vs general
Project skills may name files and functions. Library skills stay game-agnostic: use the project as a worked example ("e.g. the mole's soil uses...") but write the rule generally.

## Subagents
`.claude/agents/<role>.md` with frontmatter `name`, `description` (when to delegate to it), `tools` (least privilege: reviewers get read-only + Bash for builds), optional `model`. Body: role, skills it uses, inputs it expects, output format, handoff rules.

## Upkeep
Update a skill in the same commit as the code change that makes it stale. Keep an index (README) with one line per skill.
