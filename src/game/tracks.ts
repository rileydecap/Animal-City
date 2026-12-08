// The upgrade grid (design doc "Upgrades and progression"): 4 tracks x 5 tiers.
// Coins buy Body and Gear, Home also needs materials, Crew opens with chapter 4.
// Trust gates every tier: tier N needs trust level N.
import type { PelicanJourney } from './save';
import { trustLevel, TRUST_LEVELS } from './jobs';
import { count } from './items';

export type UpKey = keyof PelicanJourney['upgrades'];
export interface Tier { name: string; what: string; cost: number; mats?: Record<string, number>; sets: Partial<Record<UpKey, number>> }
export interface Track { id: 'body' | 'gear' | 'home' | 'crew'; name: string; icon: string; tiers: Tier[] }

export const TRACKS: Track[] = [
  { id: 'body', name: 'Body', icon: '🪶', tiers: [
    { name: 'Stronger wings', what: 'Climb faster and fly a little quicker.', cost: 150, sets: { wings: 1 } },
    { name: 'Better lungs', what: 'A quarter more stamina for long flights.', cost: 350, sets: { lungs: 1 } },
    { name: 'Bigger pouch', what: 'Carry 4 fish, and wings stronger again.', cost: 900, sets: { pouch: 1, wings: 2 } },
    { name: 'Endurance', what: 'More stamina, and your fastest wings yet.', cost: 2000, sets: { lungs: 2, wings: 3 } },
    { name: 'Ocean flyer', what: 'Carry 6 fish and fly all day.', cost: 4500, sets: { pouch: 2, lungs: 3 } },
  ] },
  { id: 'gear', name: 'Gear', icon: '🎒', tiers: [
    { name: 'Leather saddle', what: 'Passengers ride in comfort: tips +25%.', cost: 250, sets: { saddle: 1 } },
    { name: 'Headlamp', what: 'A brass lamp for night flights: night fares +75% instead of +25%.', cost: 1200, sets: { lamp: 1 } },
    { name: 'Cargo harness', what: 'Carry parcels: no complaints, fares +50%.', cost: 2000, sets: { harness: 1 } },
    { name: 'Fishing goggles', what: 'Catch two fish with every dive.', cost: 3500, sets: { goggles: 1 } },
    { name: 'Gold-trimmed saddle', what: 'Riders pay for style: all fares +20%.', cost: 8000, sets: { gild: 1 } },
  ] },
  { id: 'home', name: 'Home', icon: '🏠', tiers: [
    { name: 'A proper nest', what: 'A real nest and the Pelican Air sign.', cost: 100, sets: { nest: 1 } },
    { name: 'Launch deck', what: 'A deck at the end of the pier: a new pickup spot.', cost: 300, sets: { nest: 2 } },
    { name: 'Smokehouse', what: 'Land at home for a free snack.', cost: 700, sets: { nest: 3 } },
    { name: 'Pelican Air terminal', what: 'A waiting room on stilts. Room for 6 crew.', cost: 2500, mats: { planks: 10, rope: 4 }, sets: { nest: 4 } },
    { name: 'Harbour HQ', what: 'Flags, a windsock and a proper office. Room for 12 crew.', cost: 6000, mats: { planks: 16, rope: 8, glass: 6 }, sets: { nest: 5 } },
  ] },
  { id: 'crew', name: 'Crew', icon: '🐦', tiers: [
    { name: 'Hiring hall', what: 'Hire pelican pilots at the market notice board.', cost: 600, sets: { crewT: 1 } },
    { name: 'Uniforms', what: 'Crew look the part: crew earnings +20%.', cost: 1500, sets: { crewT: 2 } },
    { name: 'Dispatch whistle', what: 'Crew earnings +20%, and half as much trouble.', cost: 3000, sets: { crewT: 3 } },
    { name: 'Flight school', what: 'Every crew stat counts one star higher.', cost: 5500, sets: { crewT: 4 } },
    { name: 'Pelican Air fleet', what: 'The whole city flies with you: crew earnings ×1.5.', cost: 10000, sets: { crewT: 5 } },
  ] },
];

export const owned = (j: PelicanJourney, t: Tier) => Object.entries(t.sets).every(([k, v]) => (j.upgrades[k as UpKey] ?? 0) >= (v as number));
/** Tier index (0-based) of the first tier not yet owned, or 5 when the track is done. */
export const nextTier = (j: PelicanJourney, tr: Track) => { const i = tr.tiers.findIndex((t) => !owned(j, t)); return i < 0 ? tr.tiers.length : i; };

/** Why this tier can't be bought right now (null = it can). */
export function blocker(j: PelicanJourney, tr: Track, i: number): string | null {
  const t = tr.tiers[i];
  if (i > nextTier(j, tr)) return `Buy ${tr.tiers[i - 1].name} first`;
  if (tr.id === 'crew' && j.chapter < 4) return 'Opens in chapter 4';
  if (tr.id === 'crew' && i === 0 && !((j.builds.crewnests ?? 0) >= 1)) return 'Build crew nests first';
  if (trustLevel(j.trust) < i + 1) return `Needs trust: ${TRUST_LEVELS[i].name}`;
  for (const [k, n] of Object.entries(t.mats ?? {})) if (count(j.items, k) < n) return `Needs ${n} ${k}`;
  if (j.coins < t.cost) return null; // shown as a disabled price, not a lock
  return null;
}
export const canBuy = (j: PelicanJourney, tr: Track, i: number) => !owned(j, tr.tiers[i]) && !blocker(j, tr, i) && j.coins >= tr.tiers[i].cost;
export const anyAffordable = (j: PelicanJourney) => TRACKS.some((tr) => { const i = nextTier(j, tr); return i < tr.tiers.length && canBuy(j, tr, i); });
