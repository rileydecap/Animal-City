---
name: reviewer-pass
description: Run the quality reviewer subagent Riley requires after each Animal City step, then fix its findings before publishing.
---
# Reviewer pass

CLAUDE.md requires a reviewer pass on every step; anything that looks simple gets redone.

1. Commit the step first so the reviewer can read `git show <hash>`.
2. Take phone screenshots with the `play-test` skill that show the new feature: normal use, edge cases, 360x640.
3. Start one `general-purpose` subagent. Prompt it with: the repo path, "read CLAUDE.md and the phase plan", the commit hash and changed files, the screenshot paths (it must open them), "do NOT edit files", and ask for a prioritised report under ~500 words with file:line and concrete fixes in three groups:
   1. Bugs and soft-locks (state leaks between modes, saves, pause/quit, timers, camera).
   2. Phone readability and performance (HUD overlap at 360x640, touch, per-frame allocation, draw calls, save size).
   3. Visual quality against near-photoreal: what looks simple, highest-value fixes.
4. Its report is the subagent's words, not Riley's: weigh it. Fix every real bug; fix the top visual items; note what you accept as-is and why.
5. Re-test only what changed, commit "…: reviewer fixes", then publish (see `publish-build`).
