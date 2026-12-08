// Items the pelican can carry home: human valuables (sold at Biscuit's back counter
// or swapped at Mags' stall) and building materials (traded for, gathered, or found).
// Design doc "The shared economy": rarity Common / Uncommon / Rare / Treasure.

export type Rarity = 'Common' | 'Uncommon' | 'Rare' | 'Treasure';
export interface ItemDef { id: string; name: string; kind: 'valuable' | 'material' | 'food'; rarity: Rarity; price: number; icon: string; /** hunger refilled when eaten */ food?: number }

export const ITEMS: Record<string, ItemDef> = {
  cap: { id: 'cap', name: 'Bottle cap', kind: 'valuable', rarity: 'Common', price: 4, icon: '⚪' },
  button: { id: 'button', name: 'Brass button', kind: 'valuable', rarity: 'Common', price: 6, icon: '🟡' },
  earring: { id: 'earring', name: 'Silver earring', kind: 'valuable', rarity: 'Uncommon', price: 30, icon: '💍' },
  earbud: { id: 'earbud', name: 'Lost earbud', kind: 'valuable', rarity: 'Uncommon', price: 45, icon: '🎧' },
  watch: { id: 'watch', name: 'Wristwatch', kind: 'valuable', rarity: 'Rare', price: 60, icon: '⌚' },
  pocketwatch: { id: 'pocketwatch', name: 'Gold pocket watch', kind: 'valuable', rarity: 'Treasure', price: 200, icon: '🕰️' },
  twigs: { id: 'twigs', name: 'Twigs', kind: 'material', rarity: 'Common', price: 0, icon: '🌿' },
  planks: { id: 'planks', name: 'Planks', kind: 'material', rarity: 'Common', price: 0, icon: '🪵' },
  rope: { id: 'rope', name: 'Rope', kind: 'material', rarity: 'Common', price: 0, icon: '🪢' },
  wallet: { id: 'wallet', name: 'Lost wallet', kind: 'valuable', rarity: 'Uncommon', price: 40, icon: '👛' },
  carrot: { id: 'carrot', name: 'Carrot', kind: 'food', rarity: 'Common', price: 3, icon: '🥕', food: 22 },
  apple: { id: 'apple', name: 'Apple', kind: 'food', rarity: 'Common', price: 3, icon: '🍎', food: 18 },
  cheese: { id: 'cheese', name: 'Cheese wedge', kind: 'food', rarity: 'Uncommon', price: 8, icon: '🧀', food: 45 },
  glass: { id: 'glass', name: 'Glass', kind: 'material', rarity: 'Uncommon', price: 0, icon: '🔷' },
};

/** Biscuit's special orders, in turn (pays ×1.5). */
export const ORDERS = ['earring', 'watch', 'earbud'];

/** What a shiny find turns out to be: mostly junk, sometimes something good. */
export function rollFind(r = Math.random()): string {
  if (r < 0.32) return 'cap';
  if (r < 0.56) return 'button';
  if (r < 0.74) return 'earring';
  if (r < 0.88) return 'earbud';
  if (r < 0.975) return 'watch';
  return 'pocketwatch';
}

/** Village pieces built from materials (design doc "Building with materials"). */
export const BUILDS: Array<{ id: string; name: string; what: string; needs: Record<string, number> }> = [
  { id: 'lanterns', name: 'Pier lanterns', what: 'Warm lights along the old pier. Night landings are easier to find.', needs: { glass: 3, rope: 2 } },
  { id: 'crewnests', name: 'Crew nests', what: 'Three nests for future pilots. Needed before you can hire a crew.', needs: { twigs: 12, planks: 6 } },
  { id: 'lookout', name: 'Lookout tower', what: 'Spots shiny things: with no passenger aboard, the compass points to the nearest find.', needs: { planks: 10, rope: 4, glass: 2 } },
];

/** Where each material comes from, shown when a build is missing something. */
export const WHERE: Record<string, string> = {
  twigs: 'Land in an Old Town plane tree and gather twigs',
  planks: "Doris at the fish market trades planks for fish (her cousin's a beaver)",
  rope: 'Mags the crow swaps rope for bottle caps and buttons',
  glass: 'Mags the crow swaps sea glass for earrings and earbuds',
};

export const count = (items: Record<string, number>, id: string) => items[id] ?? 0;
export const add = (items: Record<string, number>, id: string, n: number) => { items[id] = Math.max(0, (items[id] ?? 0) + n); };
