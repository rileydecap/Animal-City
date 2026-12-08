---
name: fun-review
description: Judge whether a game build is actually fun - first-60-seconds clarity, core loop satisfaction, pacing and grind, reward cadence, humour, agency and surprise - scored against a rubric with specific, buildable fixes.
---
# Fun review

Play as a first-time player (no code reading first), then as a returning one. Report what it *feels* like, then why.

## Rubric (score 1–5 each, quote evidence)
1. **First 60 seconds**: do I know what to do and why? Did I do something cool?
2. **Core verb**: does doing the main action feel good on its own (see `game-feel-juice`)?
3. **Core loop**: get job → do it → get paid → spend → better at the job. Is each arrow clear and quick?
4. **Pacing**: time to first reward, first upgrade, first chapter; any stretch > 15 min with nothing new?
5. **Goals**: is the next goal always visible and motivating, short and long term?
6. **Agency and mastery**: do skill and choices change outcomes (soft landing = tip, route choice)?
7. **Surprise and variety**: new situations every few minutes? Events, characters, weather, set pieces?
8. **Humour and charm**: lines that made me smile (quote them), and lines that fell flat.
9. **Friction**: menus, walking back, waiting, unclear failure, repeated dialogue.
10. **"One more"**: at the end of the session, do I want to continue? Why / why not?

## Output
- Verdict in 2 sentences.
- Scores table.
- Top 5 fixes ranked by fun-per-effort, each concrete enough to build ("Add a +tip popup with the passenger's reaction when landing soft; today the reward is invisible").
- 3 best moments to protect.

## Method in a headless setup
Run a scripted session that plays the real loop (not teleports) for the first 5 minutes with screenshots every ~10 s; read goal text and dialogue from the DOM; log rewards and timestamps. Judge from what a player would see, not from code.
