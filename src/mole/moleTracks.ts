// The mole's upgrade grid (design doc "Mole upgrades"): 4 tracks x 5 tiers,
// bought with Coins. Reputation in the Animal Market gates the tiers: tier N
// needs reputation level N, earned by selling and stealing. Crew opens in
// chapter 3, once there's a pantry to feed the diggers.
import type { MoleJourney } from './moleGame';

export type MoleUp = keyof MoleJourney['upgrades'];
export interface MoleTier { name: string; what: string; cost: number; sets: Partial<Record<MoleUp, number>> }
export interface MoleTrack { id: 'body' | 'gear' | 'home' | 'crew'; name: string; icon: string; tiers: MoleTier[] }

export const MOLE_TRACKS: MoleTrack[] = [
  { id: 'body', name: 'Body', icon: '🐾', tiers: [
    { name: 'Steel-tipped claws', what: 'Dig a third faster and cut through tree roots.', cost: 120, sets: { claws: 1 } },
    { name: 'Bigger belly', what: 'A hunger bar 40% bigger. Fewer worm breaks.', cost: 260, sets: { belly: 1 } },
    { name: 'Keen nose', what: 'Sense 4 m farther, and smell out rarer finds.', cost: 600, sets: { nose: 1 } },
    { name: 'Diamond-edge claws', what: 'Dig faster again, straight through old stone foundations.', cost: 1400, sets: { claws: 2 } },
    { name: 'Champion digger', what: 'The biggest belly and the best nose under Old Town.', cost: 3000, sets: { belly: 2, nose: 2 } },
  ] },
  { id: 'gear', name: 'Gear', icon: '🎒', tiers: [
    { name: 'Canvas backpack', what: 'Carry 10 finds instead of 6.', cost: 150, sets: { pack: 1 } },
    { name: "Miner's lamp", what: 'A brass helmet lamp: see farther down the tunnel.', cost: 380, sets: { lamp: 1 } },
    { name: 'Big backpack', what: 'Carry 14 finds, with a bedroll on top.', cost: 900, sets: { pack: 2 } },
    { name: 'Hand drill', what: 'Digging tires you half as much.', cost: 1900, sets: { drill: 1 } },
    { name: 'Drill claws', what: 'Clockwork claws: dig half as fast again.', cost: 3800, sets: { drill: 2 } },
  ] },
  { id: 'home', name: 'Burrow', icon: '🏠', tiers: [
    { name: 'Pantry', what: 'A side room to store worms, like real moles do. Eat from it at the nest.', cost: 120, sets: { burrow: 1 } },
    { name: 'Glow mushrooms', what: 'Soft green light in the burrow. Naps refill hunger a little.', cost: 320, sets: { burrow: 2 } },
    { name: 'Workshop', what: 'A matchbox bench. Biscuit sends a runner: sell finds from the nest.', cost: 850, sets: { burrow: 3 } },
    { name: 'Burrow HQ', what: 'A map room and bunks. Room for 6 diggers.', cost: 2200, sets: { burrow: 4 } },
    { name: 'Rail cart', what: 'A tin-can cart on rails: ride from the nest to the sewer in seconds.', cost: 4500, sets: { burrow: 5 } },
  ] },
  { id: 'crew', name: 'Crew', icon: '⛏️', tiers: [
    { name: 'Hiring notice', what: 'Hire digger moles at the Animal Market. Room for 2 (6 with the HQ).', cost: 300, sets: { crewT: 1 } },
    { name: 'Lunch tins', what: 'Fed diggers dig more: hauls +20%.', cost: 950, sets: { crewT: 2 } },
    { name: 'Tunnel maps', what: 'Opens the deep clay dig site, where the rare things are.', cost: 2000, sets: { crewT: 3 } },
    { name: 'Mole union', what: 'Every digger counts one star better.', cost: 3800, sets: { crewT: 4 } },
    { name: 'Underground empire', what: 'The whole underground digs for you: hauls ×1.5.', cost: 7000, sets: { crewT: 5 } },
  ] },
];

export const REP_LEVELS = [
  { name: 'Nobody', at: 0 },
  { name: 'Known', at: 120 },
  { name: 'Respected', at: 450 },
  { name: 'Feared', at: 1200 },
  { name: 'Legend', at: 3000 },
];
export const repLevel = (rep: number) => REP_LEVELS.reduce((n, l, i) => (rep >= l.at ? i + 1 : n), 1);

export const moleOwned = (j: MoleJourney, t: MoleTier) => Object.entries(t.sets).every(([k, v]) => (j.upgrades[k as MoleUp] ?? 0) >= (v as number));
export const moleNext = (j: MoleJourney, tr: MoleTrack) => { const i = tr.tiers.findIndex((t) => !moleOwned(j, t)); return i < 0 ? tr.tiers.length : i; };

/** Why this tier can't be bought right now (null = it can). */
export function moleBlocker(j: MoleJourney, tr: MoleTrack, i: number): string | null {
  if (i > moleNext(j, tr)) return `Buy ${tr.tiers[i - 1].name} first`;
  if (j.chapter < 2) return 'Opens in chapter 2';
  if (tr.id === 'crew' && j.chapter < 3) return 'Opens in chapter 3';
  if (tr.id === 'crew' && i === 0 && j.upgrades.burrow < 1) return 'Build a pantry first: diggers eat';
  const rep = j.story.rep ?? 0;
  if (repLevel(rep) < i + 1) return `Needs reputation: ${REP_LEVELS[i].name}`;
  return null;
}
export const moleCanBuy = (j: MoleJourney, tr: MoleTrack, i: number) => !moleOwned(j, tr.tiers[i]) && !moleBlocker(j, tr, i) && j.coins >= tr.tiers[i].cost;
export const moleAnyAffordable = (j: MoleJourney) => MOLE_TRACKS.some((tr) => { const i = moleNext(j, tr); return i < tr.tiers.length && moleCanBuy(j, tr, i); });
