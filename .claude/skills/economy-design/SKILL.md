---
name: economy-design
description: Design and balance an in-game economy - faucets and sinks, earning rates per minute, price curves, multipliers, crafting/trade materials, shared markets between characters, anti-grind rules, and a spreadsheet-style simulation to check pacing before shipping.
---
# Economy design and balancing

## Start from time, not numbers
Decide how long things should take in *real minutes of play*, then derive prices:
- First upgrade affordable in **3–5 min**. Each next tier ~1.6–2.3× the previous cost, but earnings also grow, so time-to-afford stays 5–15 min.
- **No grind wall**: if a player has nothing to buy and no story step for > 15 min, the economy is broken.
- A chapter ≈ 60–120 min including story.

## Faucets and sinks
List every source (fares, tips, sales, crew income, finds) and every sink (upgrades, materials, wages, repairs, fines). Write them in a table with expected per-minute values at each chapter. Sinks should scale with faucets or money piles up and nothing matters.

## Earning formula pattern
`reward = base(distance or rarity) × skillMul(quality: soft landing, on time) × levelMul(trust/reputation tier) × upgradeMul × timeOfDayMul(night +25..75%)`. Show the parts on the pay popup ("+42 · night fare · tip: a cookie") so players learn what to optimise.

## Progress currencies
Money buys; a second number **gates** (trust, reputation, chapter). Tiers need both, so players can't skip content by grinding one route. Show the blocker text ("Needs trust: Known").

## Materials and trade
Non-money goods (planks, rope, glass, jewellery) connect systems: building the base needs materials that come from another loop (digging, scavenging, trading). A shared market lets one character's finds feed another's builds. Price goods with buy < sell spread (market buys at 50–70% of its sell price).

## Delegation income
Crew/passive income should reach ~30–50% of active income by the "boss" stage, cost wages, and need occasional attention. Use **play-time shifts**, never wall-clock, so nothing pays while paused/offline unless you deliberately design offline rewards (and cap them).

## Simulate before shipping
Write a tiny script (Node) that plays a "typical" player: earnings per minute by chapter, buys the cheapest useful upgrade when affordable, logs time-to-each-tier and money idle. Check: no gap > 15 min, no tier bought before its story moment, end-game money still has sinks. Keep the script in `tools/econ-sim.mjs` and rerun on every price change.

## Tuning signals from play tests
Log coins over time in scripted runs; reviewers report "felt grindy at X" or "too rich at Y". Adjust base values first, multipliers second, costs last.

## Fairness and kids
No real-money purchases unless the owner decides it explicitly; no loot boxes; failures cost time or a small fee, never everything.
