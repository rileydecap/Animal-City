// The mole's crew (design doc "Underground Boss"): digger moles hired at the
// Animal Market, each with a trait. Send them to a dig site; every shift they
// bring back a haul to the nest. They want Coins and a worm from the pantry
// each shift, and walk off if they're unhappy for too long.
import { rollFind } from '../game/items';
import type { MoleJourney } from './moleGame';

export interface Digger {
  id: string; name: string;
  dig: number; nose: number;        // 1..5 stars
  trait: string; wage: number; happy: number;
  site: string;                     // SITES id or '' (resting at the nest)
  shade: number;                    // fur shade 0..1, so the crew don't all look alike
}

export const SHIFT = 150;           // seconds of play per shift

export const SITES = [
  { id: 'square', name: 'Under the square', what: 'Lost coins and buttons, the odd earring.', bias: 0, extra: 0, tier: 1 },
  { id: 'clay', name: 'The deep clay', what: 'Hard going, but watches and old gold turn up.', bias: 0.9, extra: 0.6, tier: 3 },
];

export const DIG_TRAITS: Record<string, string> = {
  'Fast Digger': 'Counts one star faster.',
  'Treasure Nose': 'Finds rarer things.',
  'Strong Back': 'Carries one more find home.',
  'Night Owl': 'Works late: an extra find every other shift.',
};
const TRAIT_IDS = Object.keys(DIG_TRAITS);
const NAMES = ['Clod', 'Mudge', 'Pebble', 'Tilly', 'Ferris', 'Nell', 'Grub', 'Dunk', 'Rook', 'Spud', 'Hazel', 'Bramble', 'Loam', 'Wick', 'Peg', 'Old Tom'];

/** Crew room: 2 in the nest, 6 once the HQ is dug. */
export const crewRoom = (j: MoleJourney) => (j.upgrades.crewT < 1 ? 0 : j.upgrades.burrow >= 4 ? 6 : 2);
export const crewMul = (tier: number) => [1, 1, 1.2, 1.2, 1.2, 1.5][tier] ?? 1;

export function digCandidate(seed: number): Digger {
  let s = (seed * 7919 + 104729) % 233280;
  const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const dig = 1 + Math.floor(r() * 5), nose = 1 + Math.floor(r() * 5);
  const trait = TRAIT_IDS[Math.floor(r() * TRAIT_IDS.length)];
  const name = NAMES[Math.floor(r() * NAMES.length)];
  const d: Digger = { id: `d${seed}`, name, dig, nose, trait, wage: 0, happy: 75, site: '', shade: r() };
  d.wage = Math.round(8 + (dig + nose) * 2.2 + (trait === 'Strong Back' ? 4 : 0));
  return d;
}

/** One shift's haul from one digger: a list of item ids. */
export function haul(d: Digger, tier: number, shift: number): string[] {
  const site = SITES.find((x) => x.id === d.site);
  if (!site) return [];
  const bonus = tier >= 4 ? 1 : 0;
  const dig = Math.min(6, d.dig + bonus + (d.trait === 'Fast Digger' ? 1 : 0));
  const nose = Math.min(6, d.nose + bonus + (d.trait === 'Treasure Nose' ? 1.5 : 0));
  let n = (0.4 + dig * 0.3 + site.extra) * crewMul(tier) + Math.random() * 0.8;
  if (d.trait === 'Strong Back') n += 1;
  if (d.trait === 'Night Owl' && shift % 2) n += 1;
  if (d.happy < 30) n *= 0.6;
  const out: string[] = [];
  for (let i = 0; i < Math.max(1, Math.floor(n)); i++) out.push(rollFind(1 - Math.pow(Math.random(), 1 + nose * 0.12 + site.bias)));
  return out;
}

export const stars = (n: number) => '★'.repeat(n) + '☆'.repeat(Math.max(0, 5 - n));
