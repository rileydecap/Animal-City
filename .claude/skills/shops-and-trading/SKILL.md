---
name: shops-and-trading
description: Shops, markets and barter between characters - item definitions, buy/sell spreads, a shared market used by several playable characters, haggling and reputation, NPC traders with personalities, and a shop UI that is fast on phones.
---
# Shops, markets and trading

## Items
```ts
const ITEMS: Record<string, { name: string; kind: 'valuable' | 'material' | 'food' | 'junk'; base: number; icon: string; note: string }>
```
Stack counts in `journey.items: Record<id, number>`. One shared item table across all characters so finds flow between journeys.

## Prices
- Trader sells at `base`, buys at 50–70% of base (spread = the trader's margin and your sink).
- Rarity and condition multipliers; daily demand (one item "wanted today" at +50%) gives a reason to explore.
- Reputation with a trader improves buy prices (+5% per level) and unlocks stock.

## Shared market
One market place in the world that every character can reach their own way (pelican lands at the stalls, mole pops up under them). Market upgrades paid by any character are stored in `slot.flags` and apply to all.

## Haggling (optional, keep it light)
One tap mini-choice: "Ask more" with a % chance based on reputation and item rarity; failure = they get grumpy (price locked for a day). Never more than one step deep.

## Barter
Some traders want items, not coins ("3 bottle caps for a coil of rope"). Barter offers are data: `{ give: {rope: 1}, want: {caps: 3} }`.

## NPC traders
Each trader is a character (sheet, lines for greeting, buying, refusing, haggling). Their stall/den is a small set with props and warm light — a place players like returning to.

## UI
Two tabs (Sell / Buy) or a single list with Sell buttons; quantity steppers (1 / all); totals update live; big confirm; coin count-up after. Menus pause play but keep NPC/idle animation running.

## Anti-exploit
Buy and sell prices never cross; selling an item you just bought loses money. Stock limits per day.
