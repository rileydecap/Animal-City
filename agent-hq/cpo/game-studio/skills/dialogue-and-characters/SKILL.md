---
name: dialogue-and-characters
description: Write a memorable cast and short, funny in-game dialogue - character sheets (want, quirk, voice), line tables per situation with cooldowns, speech bubbles over the world, choices with consequences, and keeping it readable on a phone.
---
# Dialogue and characters

## Character sheet (one per named NPC)
- Name that tells you who they are (Mrs. Pennywhistle, Captain Gristle, Doris, The Duke).
- Species and job; **want** (what they need from the player); **quirk** (one funny habit); **voice** (3 adjectives + a sample line).
- Arc: how they change across chapters (rival → grudging ally).
- Relationship hook: tips, gifts, unlocks.

## Line tables, not scripts
```ts
lines: {
  ask:    ["Are you the flying taxi, dear? My grandchildren live on the green roof."],
  pick:   ['Mind the prickles, dear.'],
  scared: ['Oh my stars!', 'Slower, young bird!'],  thrill: [],
  bump:   ['Goodness gracious!', 'I shall be writing a letter.'],
  thanks: ['Lovely flight, dear. Have a cookie.'],
  refuse: ['Not today, dear, my knees.'],
}
```
Situations come from gameplay events. Pick randomly without immediate repeats; cooldown per situation (≥ 4 s) so bumps don't spam.

## Writing rules
- **≤ 12 words per bubble** on phones, ≤ 2 bubbles per beat. Cut every word that isn't a joke or information.
- Every line does one job: inform (where to go), characterise, or make the player smile.
- Comedy: specificity ("I am ninety-one in hedgehog years"), escalation, undercutting, animals misunderstanding human things.
- Keep it all-ages; danger is being chased off, never hurt.
- Original names and characters only; no references that imitate existing games or franchises.

## Story dialogue
Short exchanges at chapter beats (3–6 lines), triggered by proximity, shown as bubbles with the speaker's name, auto-advancing (2.5 s + 0.05 s/char) with tap-to-skip. Big reveals get a close-up camera.

## Choices
Offer at most two options, each a clear verb with its consequence visible ("Buy him out — 2,000 Coins" / "Sink his throne — risky"). Store the choice in `story` and pay it off later (an NPC remembers).

## Narrator
A one-line narrator at the opening and chapter banners sets tone ("The humans think they run this city.").

## Review
Read all lines of a character aloud in sequence: do they sound like one person? Any line > 12 words? Any repeated joke? A fun reviewer pass should quote the 3 best and 3 worst lines.
