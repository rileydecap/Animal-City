---
name: upgrade-trees
description: Build upgrade grids (tracks x tiers) that are easy to read and extend - data-driven tiers with costs, materials and gates, owned/next/blocker/canBuy helpers, one applyUpgrades() that makes the world match the save, and a shop screen that explains every lock.
---
# Upgrade trees

## Data, not code
```ts
interface Tier { name: string; what: string; cost: number; mats?: Record<string, number>; sets: Partial<Record<UpKey, number>> }
interface Track { id: string; name: string; icon: string; tiers: Tier[] }
export const TRACKS: Track[] = [
  { id: 'body', name: 'Body', icon: '🪶', tiers: [
    { name: 'Stronger wings', what: 'Climb faster and fly a little quicker.', cost: 150, sets: { wings: 1 } }, ... ] },
  { id: 'gear', ... }, { id: 'home', ... }, { id: 'crew', ... },
];
```
4 tracks × 5 tiers is a sweet spot: Body (stats), Gear (new abilities/multipliers), Home (base building, needs materials), Crew (delegation). `what` is one line in plain words saying the *effect the player will feel*.

## Helpers
```ts
owned(j, tier)      = every sets[k] <= j.upgrades[k]
nextTier(j, track)  = first not owned
blocker(j, track, i): string | null  // "Buy X first", "Opens in chapter 4", "Needs trust: Known", "Needs 10 planks"
canBuy(j, track, i) = !owned && !blocker && coins >= cost
anyAffordable(j)    → show a dot on the menu button
```
`sets` writes levels into the save's `upgrades` record, so several tiers can raise the same stat (wings 1 → 2 → 3) and old saves migrate cleanly.

## One function makes the world match the save
`applyUpgrades()` sets stats on the controller, gear on the model, rooms/props in the base, crew count — idempotent. Call it on load and after every purchase, then warm shaders (`shader-warmup`) while the shop is open.

## Shop screen
Grid of track columns; each tier card shows name, what, cost (+ materials), and state: owned ✓, buyable (accent), locked (dimmed + blocker text). Buying: deduct, `applyUpgrades()`, celebrate (banner + sound + visible change in the world within 2 s), autosave.

## Design rules
- Every tier changes something visible or felt. No +2% stats.
- Gates come from progress (trust/rep/chapter) so the tree paces the story.
- A second playable character gets its own file mirroring the shape (`<char>Tracks.ts`) with its own gate number.
- When restructuring an existing tree, write a migration that maps old levels to new tiers and refunds the difference.
