// Saves: up to 3 Cities, each holding one journey per animal (design doc "Save system").
// Stored as versioned JSON in IndexedDB, with the last 3 autosaves kept per journey.

import type { CrewMember } from './crew';

import { newMole, type MoleJourney } from '../mole/moleGame';

export type AnimalId = 'pelican' | 'mole' | 'dog';

export interface PelicanJourney {
  name: string;
  look: { variant: number; accessory: 'none' | 'band' | 'bandana' };
  coins: number;
  earnedToday: number;
  trust: number;              // trust points; levels at 0 / 25 / 70
  upgrades: { wings: number; lungs: number; pouch: number; nest: number; lamp: number; saddle: number; harness: number; goggles: number; gild: number; crewT: number };
  /** Hired pelican pilots (Crew track). */
  crew: CrewMember[];
  /** Time of day when last saved, so night isn't lost to a reload. */
  hour?: number;
  regulars: Record<string, { rides: number; met: boolean }>;
  deliveries: number;
  fish: number;               // fish carried to sell
  tutorial: number;           // first-ride tutorial step (99 = done)
  playtime: number;           // seconds
  chapter: number;
  /** Story progress flags and step counters (e.g. c2 = chapter 2 step, oldtown = visited). */
  story: Record<string, number>;
  /** Valuables and building materials carried home. */
  items: Record<string, number>;
  /** Village pieces built from materials. */
  builds: Record<string, number>;
}

export interface City {
  id: number;
  created: number;
  flags: Record<string, boolean>;
  journeys: { pelican?: PelicanJourney; mole?: MoleJourney; dog?: unknown };
}

export interface SaveRoot { version: 1; cities: City[]; last: { city: number; animal: AnimalId } | null }

const DB = 'animal-city', STORE = 'saves', KEY = 'root';
const empty = (): SaveRoot => ({ version: 1, cities: [], last: null });

export function newPelican(name: string, variant = 0, accessory: PelicanJourney['look']['accessory'] = 'none'): PelicanJourney {
  return {
    name, look: { variant, accessory }, coins: 0, earnedToday: 0, trust: 0,
    upgrades: { wings: 0, lungs: 0, pouch: 0, nest: 0, lamp: 0, saddle: 0, harness: 0, goggles: 0, gild: 0, crewT: 0 }, crew: [],
    regulars: {}, deliveries: 0, fish: 0, tutorial: 0, playtime: 0, chapter: 1, story: {}, items: {}, builds: {},
  };
}

let dbP: Promise<IDBDatabase | null> | null = null;
function openDB(): Promise<IDBDatabase | null> {
  return (dbP ??= new Promise((res) => {
    try {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
      r.onblocked = () => res(null);
      setTimeout(() => res(null), 4000); // never hang the game on storage
    } catch { res(null); }
  }));
}

async function idbGet<T>(key: string): Promise<T | undefined> {
  const db = await openDB();
  if (!db) { try { const s = localStorage.getItem(`${DB}.${key}`); return s ? JSON.parse(s) : undefined; } catch { return undefined; } }
  return new Promise((res) => {
    const tx = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
    tx.onsuccess = () => res(tx.result as T);
    tx.onerror = () => res(undefined);
  });
}

async function idbSet(key: string, value: unknown) {
  const db = await openDB();
  if (!db) { try { localStorage.setItem(`${DB}.${key}`, JSON.stringify(value)); } catch { /* storage unavailable */ } return; }
  await new Promise<void>((res) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => res();
    tx.onerror = () => res();
  });
}

/** Saves from before the upgrade grid bought wings, lungs and pouch separately.
 *  Map them onto Body tiers in order and refund what no longer counts. */
function toTracks(j: PelicanJourney) {
  const u = j.upgrades;
  const sum = (a: number[], n: number) => a.slice(0, n).reduce((x, y) => x + y, 0);
  const spent = sum([150, 400, 900], u.wings) + sum([120, 350, 800], u.lungs) + sum([200, 500], u.pouch);
  const body: Array<[number, Partial<PelicanJourney['upgrades']>]> = [[150, { wings: 1 }], [350, { lungs: 1 }], [900, { pouch: 1, wings: 2 }], [2000, { lungs: 2, wings: 3 }], [4500, { pouch: 2, lungs: 3 }]];
  const next = { wings: 0, lungs: 0, pouch: 0 } as any;
  let cost = 0;
  for (const [c, sets] of body) {
    if (!Object.entries(sets).every(([k, v]) => (u as any)[k] >= (v as number))) break;
    Object.assign(next, Object.fromEntries(Object.entries(sets).map(([k, v]) => [k, Math.max(next[k], v as number)])));
    cost += c;
  }
  u.wings = next.wings; u.lungs = next.lungs; u.pouch = next.pouch;
  if (spent > cost) j.coins += spent - cost;
  if (u.lamp >= 1) u.saddle = 1; // the headlamp now sits after the saddle: a gift
}

/** Upgrade older save shapes in place. */
function migrate(root: any): SaveRoot {
  if (!root || typeof root !== 'object' || !Array.isArray(root.cities)) return empty();
  for (const c of root.cities) {
    const p = c.journeys?.pelican;
    if (p) {
      const old = p.upgrades && p.upgrades.saddle === undefined;
      const d = newPelican(p.name ?? 'Pelican');
      c.journeys.pelican = { ...d, ...p, upgrades: { ...d.upgrades, ...(p.upgrades ?? {}) }, look: { ...d.look, ...(p.look ?? {}) }, story: { ...(p.story ?? {}) }, items: { ...(p.items ?? {}) }, builds: { ...(p.builds ?? {}) }, crew: [...(p.crew ?? [])] };
      if (old) toTracks(c.journeys.pelican);
    }
    const m = c.journeys?.mole;
    if (m) {
      const d = newMole(m.name ?? 'Mole');
      c.journeys.mole = { ...d, ...m, upgrades: { ...d.upgrades, ...(m.upgrades ?? {}) }, story: { ...(m.story ?? {}) }, items: { ...(m.items ?? {}) }, tunnels: [...(m.tunnels ?? [])] };
    }
  }
  root.version = 1;
  return root as SaveRoot;
}

export class SaveStore {
  root: SaveRoot = empty();
  private autoN = 0;

  async load() {
    this.root = migrate(await idbGet(KEY));
    return this.root;
  }

  async write() {
    await idbSet(KEY, this.root);
  }

  /** Autosave: writes the root and keeps a rolling copy of the last 3 states of this journey. */
  async autosave(city: number, animal: AnimalId) {
    this.root.last = { city, animal };
    await this.write();
    const j = this.root.cities[city]?.journeys[animal];
    if (j) await idbSet(`auto.${city}.${animal}.${this.autoN++ % 3}`, { at: Date.now(), journey: j });
  }

  newCity(): number {
    if (this.root.cities.length >= 3) throw new Error('You can have up to 3 Cities.');
    const id = this.root.cities.length;
    this.root.cities.push({ id, created: Date.now(), flags: {}, journeys: {} });
    return id;
  }

  exportJSON() { return JSON.stringify(this.root, null, 2); }
  async importJSON(text: string) { this.root = migrate(JSON.parse(text)); await this.write(); }
}
