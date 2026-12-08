// Pelican Air crew (design doc "Crew system"): hired pelican pilots who fly
// routes for passive income, want daily wages, get unhappy when unpaid, and
// sometimes get into trouble that becomes a little rescue mission.
import { Group, Vector3, type Scene } from 'three/webgpu';
import type { PelicanJourney } from './save';
import type { Pelican } from '../animals/pelican/model';

export interface CrewMember {
  id: string; name: string;
  speed: number; care: number; stamina: number; // 1..5 stars
  trait: string; wage: number; happy: number;  // happy 0..100
  route: string;                               // ROUTES id or '' (resting)
  variant: number;
  /** Hired since the last dawn: no wage due yet. */
  fresh?: boolean;
}

export interface Route { id: string; name: string; base: number; minChapter: number; center: Vector3; radius: number; alt: number }
export const ROUTES: Route[] = [
  { id: 'harbour', name: 'Harbour hops', base: 10, minChapter: 1, center: new Vector3(5, 0, 20), radius: 38, alt: 16 },
  { id: 'oldtown', name: 'Old Town runs', base: 14, minChapter: 2, center: new Vector3(0, 0, -105), radius: 34, alt: 26 },
  { id: 'downtown', name: 'Downtown commuters', base: 20, minChapter: 4, center: new Vector3(-20, 0, -220), radius: 45, alt: 42 },
];

export const TRAITS: Record<string, string> = {
  Steady: 'Slow but sure. Never needs rescuing.',
  Showoff: 'Loops for the thrill-seekers. Earns a bit more.',
  Early: 'Up before dawn. Earns a little more in the morning.',
  Chatty: 'Passengers love her stories. Happier on long routes.',
  Thrifty: 'Asks for a smaller wage.',
  Hungry: 'Eats a fish at payday. Grumpy if there is none.',
};

const NAMES = ['Gus', 'Marlow', 'Pearl', 'Hector', 'Wren', 'Biddy', 'Ozzie', 'Juniper', 'Barnaby', 'Fern', 'Captain Lou', 'Tilly', 'Rufus', 'Mabel', 'Sprat', 'Dot'];
const TRAIT_IDS = Object.keys(TRAITS);

/** Crew upgrades on the Crew track (tier -> effect). */
export const crewMul = (tier: number) => [1, 1, 1.15, 1.3, 1.3, 1.6][tier] ?? 1;
/** Mood drift per game hour on a route: the harbour is easy, Downtown wears pilots out. */
export const routeMood = (route: string) => (route === 'downtown' ? -1.2 : route === 'oldtown' ? -0.5 : 0.5);
/** Long routes need stamina (Flight school counts one star higher). */
export const routeOk = (c: CrewMember, route: string, tier: number) => Math.min(5, c.stamina + (tier >= 4 ? 1 : 0)) >= (route === 'downtown' ? 3 : route === 'oldtown' ? 2 : 1);
export const crewCap = (j: PelicanJourney) => ((j.builds.crewnests ?? 0) < 1 ? 0 : j.upgrades.nest >= 5 ? 12 : j.upgrades.nest >= 4 ? 6 : 3);

export function candidate(seed: number): CrewMember {
  let s = seed * 9301 + 49297;
  const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const speed = 1 + Math.floor(r() * 5), care = 1 + Math.floor(r() * 5), stamina = 1 + Math.floor(r() * 5);
  const trait = TRAIT_IDS[Math.floor(r() * TRAIT_IDS.length)];
  const c: CrewMember = { id: `c${seed}`, name: NAMES[Math.floor(r() * NAMES.length)], speed, care, stamina, trait, wage: 0, happy: 70, route: 'harbour', variant: Math.floor(r() * 3) };
  // wage follows what they'd earn on the harbour route, so better pilots cost more
  let day = 0;
  for (let h = 0; h < 24; h++) day += hourly(c, 0, h);
  c.wage = Math.round(day * 0.55 * (trait === 'Thrifty' ? 0.75 : 1));
  c.route = '';
  return c;
}

/** Coins one crew member earns in one game hour on their route. */
export function hourly(c: CrewMember, tier: number, hour: number): number {
  const rt = ROUTES.find((x) => x.id === c.route);
  if (!rt) return 0;
  const bonus = tier >= 4 ? 1 : 0;
  const stars = Math.min(5, c.speed + bonus) * 0.45 + Math.min(5, c.care + bonus) * 0.35 + Math.min(5, c.stamina + bonus) * 0.2;
  const mood = 0.5 + (c.happy / 100) * 0.6;
  const night = hour < 6 || hour > 21 ? 0.4 : 1; // most crew sleep at night
  const early = c.trait === 'Early' && hour >= 5 && hour < 10 ? 1.4 : 1;
  const show = c.trait === 'Showoff' ? 1.15 : 1;
  const chat = c.trait === 'Chatty' && rt.id !== 'harbour' ? 1.1 : 1;
  return rt.base * (0.55 + stars * 0.22) * mood * night * early * show * chat * crewMul(tier);
}

export const stars = (n: number) => '★'.repeat(n) + '☆'.repeat(5 - n);

/** Crew trouble: someone needs help at a place. Resolved by perching there. */
export interface Trouble { crew: string; place: string; text: string; until: number }
export const TROUBLES: Array<{ place: string; text: (n: string) => string; fix: string }> = [
  { place: 'boat 2', text: (n) => `${n} is tangled in fishing line on the blue boat!`, fix: 'You peck the line loose.' },
  { place: 'clock tower', text: (n) => `${n} is stuck in the clock tower bell. It's nearly the hour!`, fix: 'You wriggle them free. BONG.' },
  { place: 'main pier end', text: (n) => `${n} dropped a passenger's hat in the water at the main pier.`, fix: 'You fish the hat out. Soggy but saved.' },
  { place: 'north roof', text: (n) => `${n} is being bossed around by gulls on the north roof.`, fix: 'You puff up your pouch. The gulls leave.' },
  { place: 'fountain', text: (n) => `${n} landed in the fountain and won't admit they're stuck.`, fix: 'You help them out with dignity intact. Mostly.' },
];

/** Crew pilots flying their routes: up to three birds in the sky, for life and as a reward. */
export class CrewFlyers {
  private birds: Array<{ p: Pelican; g: Group; ang: number; id: string; flapT: number; yaw?: number; roll?: number }> = [];
  constructor(private scene: Scene, private make: () => Pelican) {}

  sync(crew: CrewMember[]) {
    const flying = crew.filter((c) => c.route && c.id !== 'gristle').slice(0, 3);
    for (const b of [...this.birds]) if (!flying.some((c) => c.id === b.id)) { b.g.visible = false; b.id = ''; }
    for (const c of flying) {
      if (this.birds.some((b) => b.id === c.id)) continue;
      // reuse a hidden bird before building a new one
      const free = this.birds.find((b) => !b.id);
      if (free) { free.id = c.id; free.g.visible = true; free.p.setLook(c.variant, c.variant === 2 ? 'bandana' : 'band'); continue; }
      const p = this.make();
      p.setLook(c.variant, c.variant === 2 ? 'bandana' : 'band');
      const g = new Group();
      g.add(p.root);
      g.scale.setScalar(1);
      this.scene.add(g);
      this.birds.push({ p, g, ang: Math.random() * 6.28, id: c.id, flapT: Math.random() * 4 });
    }
  }

  update(dt: number, crew: CrewMember[]) {
    for (const b of this.birds) {
      if (!b.id) continue;
      const c = crew.find((x) => x.id === b.id);
      const rt = ROUTES.find((x) => x.id === c?.route);
      if (!c || !rt) continue;
      const w = (9 + c.speed) / rt.radius;
      b.ang += dt * w;
      const wob = Math.sin(b.ang * 2.3) * 0.25;
      const x = rt.center.x + Math.cos(b.ang) * rt.radius * (1 + wob * 0.3);
      const z = rt.center.z + Math.sin(b.ang) * rt.radius * 0.8;
      const y = rt.alt + Math.sin(b.ang * 1.7) * 3;
      const prev = b.g.position.clone();
      b.g.position.set(x, y, z);
      const v = b.g.position.clone().sub(prev);
      if (v.lengthSq() > 1e-6 && dt > 0) {
        const yaw = Math.atan2(v.x, v.z);
        let dy = yaw - (b.yaw ?? yaw); dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        b.yaw = yaw;
        b.roll = (b.roll ?? 0) + (Math.max(-0.7, Math.min(0.7, -(dy / dt) * 1.4)) - (b.roll ?? 0)) * Math.min(1, dt * 2);
        b.g.rotation.set(-Math.atan2(v.y, Math.hypot(v.x, v.z)), yaw, b.roll, 'YXZ');
      }
      b.flapT += dt;
      // flap on the climbs, glide on the descents
      const climbing = v.y > 0;
      const cyc = b.flapT % 4, amt = climbing ? (cyc < 2 ? Math.sin((cyc / 2) * Math.PI) : 0.15) : 0;
      b.p.updateFlight(dt, { fold: 0, flap: Math.sin(b.flapT * 9) * amt, legs: 0, pouch: 0.2, lookYaw: 0 });
    }
  }

  /** Build hidden birds ahead of time so hiring doesn't stall. */
  prewarm(n: number) { while (this.birds.length < n) { const p = this.make(); const g = new Group(); g.add(p.root); g.visible = false; this.scene.add(g); this.birds.push({ p, g, ang: Math.random() * 6.28, id: '', flapT: Math.random() * 4 }); } }

  dispose() { for (const b of this.birds) { this.scene.remove(b.g); b.p.dispose(); } this.birds = []; }
}
