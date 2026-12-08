// Pelican Air ride jobs: find a passenger, pick them up, fly them there, get paid.
// Trust grows with gentle, on-time trips (levels 1-3 in the vertical slice) and
// three named regulars give the harbour a cast.
import { Scene, Vector3, MathUtils } from 'three/webgpu';
import type { Flight } from './flight';
import type { Place } from './places';
import type { PelicanJourney } from './save';
import { makeCritter, type Critter, type CritterKind } from './critters';
import { Beacon } from './beacon';

export const TRUST_LEVELS: Array<{ at: number; name: string }> = [
  { at: 0, name: 'Stranger' },
  { at: 25, name: 'Known' },
  { at: 70, name: 'Trusted' },
  { at: 150, name: 'Favorite' },
  { at: 280, name: 'Legend' },
];
export const MAX_TRUST_LEVEL = TRUST_LEVELS.length;
export const trustLevel = (t: number) => { let l = 1; for (let i = 0; i < TRUST_LEVELS.length; i++) if (t >= TRUST_LEVELS[i].at) l = i + 1; return l; };
/** Fare multiplier by trust level: Trusted +25%, Favorite +75%, Legend +100%. */
export const fareMul = (lvl: number) => [1, 1, 1.25, 1.75, 2][lvl - 1] ?? 1;

interface PassengerDef {
  id: string; name: string; kind: CritterKind; regular: boolean;
  likesThrills: boolean; tipMul: number; tipNote?: string; cargo?: boolean;
  lines: { ask: string[]; pick: string[]; scared: string[]; thrill: string[]; bump: string[]; thanks: string[]; refuse: string[] };
  route?: [string, string];
  unlock: number; // trust level needed to show up
  /** Story passengers: not counted as random, delivered event reported to the story. */
  story?: boolean;
}

const COMMON = {
  bump: ['Watch it!', 'My spine!', 'Ow ow ow.', 'Was that a wall?'],
  refuse: ["In your mouth? I don't think so.", 'You look... damp. No thanks.', 'Maybe when you have reviews.'],
};

export const REGULARS: PassengerDef[] = [
  {
    id: 'pip', name: 'Pip', kind: 'mouse', regular: true, likesThrills: true, tipMul: 1, unlock: 1, route: ['old pier', 'boat 1'],
    lines: {
      ask: ["You're a pelican? With a mouth that big? Perfect. I need the Marigold."],
      pick: ['Smells like anchovies in here. Love it.', "Go go go!"],
      scared: ['Wheee... wait, too much wheee!'], thrill: ['DO THAT AGAIN!', 'Best. Commute. Ever.'],
      bump: COMMON.bump, thanks: ['Five stars. I would tell my friends, but they are all mice.', "Same time tomorrow, Captain?"], refuse: COMMON.refuse,
    },
  },
  {
    id: 'pennywhistle', name: 'Mrs. Pennywhistle', kind: 'hedgehog', regular: true, likesThrills: false, tipMul: 1.6, tipNote: 'and a cookie', unlock: 2, route: ['fish market', 'roof 7'],
    lines: {
      ask: ['Are you the flying taxi, dear? My grandchildren live on the green roof.'],
      pick: ['Mind the prickles, dear.', 'Gently now. I am ninety-one in hedgehog years.'],
      scared: ['Oh my stars!', 'Slower, young bird!', 'My hat! I am not wearing a hat but MY HAT!'], thrill: [],
      bump: ['Goodness gracious!', 'I shall be writing a letter.'], thanks: ['Lovely flight, dear. Have a cookie.', 'Such a gentle bird. Same time Tuesday.'], refuse: ['Not today, dear, my knees.'],
    },
  },
  {
    id: 'doris', name: 'Doris', kind: 'frog', regular: true, likesThrills: false, tipMul: 1.3, unlock: 3, route: ['boat 2', 'fish market'],
    lines: {
      ask: ["Oi, bird. Doris. Fish market, chop chop, I've got a stall to run."],
      pick: ["It's wet in here. I like that about you."], scared: ['Easy, I just had lunch!'], thrill: [],
      bump: ['RIBBIT. That means "careful".'], thanks: ["Not bad, bird. I'll tell the market you're alright.", 'Keep the change. Actually no, I want the change.'], refuse: ['Busy. Ask me later.'],
    },
  },
  {
    id: 'clementine', name: 'Clementine', kind: 'squirrel', regular: true, likesThrills: true, tipMul: 1.2, tipNote: 'and a croissant', unlock: 2, route: ['cafe', 'main pier end'],
    lines: {
      ask: ['Morning! Clementine, I make the coffee at the Harbour Light. Can you get me to the pier before the ferry?'],
      pick: ['Ooh, roomy. Do you do loyalty cards?', 'Mind the tail!'],
      scared: [], thrill: ['Wheee! Better than a double espresso!', 'Again! Do the swoop!'],
      bump: COMMON.bump, thanks: ['Here, a croissant. Still warm. Mostly.', 'See you tomorrow, flyer!'], refuse: ['Shift starts soon, sorry!'],
    },
  },
];

/** Parcels for the cargo harness: no complaints, better pay, a small tip from the recipient. */
const PARCELS: Array<Omit<PassengerDef, 'id' | 'route' | 'unlock' | 'regular'>> = [
  { name: 'A parcel', kind: 'parcel', likesThrills: true, tipMul: 0.4, cargo: true, lines: { ask: ['(A parcel wrapped in fish paper. FRAGILE, says the label.)'], pick: ['(It rattles a little.)'], scared: [], thrill: [], bump: ['(Something inside goes clink.)'], thanks: ['The recipient waves a wing. Parcel delivered.'], refuse: [] } },
  { name: 'A crate of figs', kind: 'parcel', likesThrills: true, tipMul: 0.4, cargo: true, lines: { ask: ['(A crate of figs for the café. It smells wonderful.)'], pick: ['(You resist eating one.)'], scared: [], thrill: [], bump: ['(A fig falls out. Probably fine.)'], thanks: ['Delivered. Somebody shouts thank you from a window.'], refuse: [] } },
];
const RANDOMS: Array<Omit<PassengerDef, 'id' | 'route' | 'unlock' | 'regular'>> = [
  { name: 'A hedgehog', kind: 'hedgehog', likesThrills: false, tipMul: 1, lines: { ask: ['Excuse me, can you take me across?'], pick: ['Prickles in. Ready.'], scared: ['Eek!'], thrill: [], bump: COMMON.bump, thanks: ['Thanks, bird!'], refuse: COMMON.refuse } },
  { name: 'A squirrel', kind: 'squirrel', likesThrills: true, tipMul: 1.1, lines: { ask: ['Hey! Hey! You fly? Take me!'], pick: ['Fast please!'], scared: [], thrill: ['Yesss!', 'Faster!'], bump: COMMON.bump, thanks: ['Again tomorrow!'], refuse: ['Nah, you look slow.'] } },
  { name: 'A frog', kind: 'frog', likesThrills: false, tipMul: 0.9, lines: { ask: ["Ribbit. I'm late."], pick: ['Cosy.'], scared: ['Ribbit!!'], thrill: [], bump: COMMON.bump, thanks: ['Ribbit. Thanks.'], refuse: ["I'll hop, thanks."] } },
  { name: 'A mouse', kind: 'mouse', likesThrills: true, tipMul: 1, lines: { ask: ['Squeak! Ride, please?'], pick: ['Wheee!'], scared: ['Squeak!'], thrill: ['Squeee!'], bump: COMMON.bump, thanks: ['Squeak of thanks!'], refuse: ['Squeak... no.'] } },
];

export interface JobUI {
  /** Called after every delivery (for story and chapter goals). */
  delivered?(info: { id: string; rush: boolean; onTime: boolean; night: boolean; comfort: number }): void;
  /** Is it night now? (night flights pay more) */
  isNight?(): boolean;
  /** Is the booking board open? (rush jobs) */
  boardOpen?(): boolean;
  /** Night fare multiplier (better with the headlamp). */
  nightMul?(): number;
  /** Fare and tip multipliers from gear (gold saddle, leather saddle). */
  payMul?(): number;
  tipMul?(): number;
  /** Cargo harness owned: parcels appear on the job board. */
  cargo?(): boolean;
  say(text: string, at: Vector3, who?: string): void;
  goal(text: string, flash?: boolean): void;
  paid(base: number, tip: number, note: string, trustDelta: number): void;
  toast(text: string): void;
  sound(name: 'pickup' | 'coin' | 'refuse' | 'drop' | 'levelup' | 'cheer' | 'scared'): void;
  levelUp(level: number, name: string): void;
}

type JobState = 'waiting' | 'carrying' | 'leaving';
interface Job {
  def: PassengerDef; from: Place; to: Place; critter: Critter; beacon: Beacon;
  state: JobState; asked: boolean; pay: number; comfort: number; t: number; tCarry: number; lineCD: number; thrillCD: number;
  rush: number; // seconds allowed once picked up (0 = not a rush job)
  night: boolean;
}

export class Jobs {
  jobs: Job[] = [];
  private destBeacon = new Beacon(18, 0.8);
  private spawnCD = 2;
  private t = 0;
  current: Job | null = null;
  private lastBird = new Vector3();
  private hintUntil = 0;
  guidance = true;
  private timers: number[] = [];
  touch = true;
  /** Set while the story owns the goal line (race, rival): no idle hints, no new passengers. */
  quiet = false;

  constructor(private scene: Scene, private places: Place[], private j: PelicanJourney, private ui: JobUI) {
    this.destBeacon.setColor(0x7ec8ff);
    this.destBeacon.setAlpha(0);
    scene.add(this.destBeacon.group);
  }

  dispose() {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    for (const x of this.jobs) { this.scene.remove(x.critter.group); this.scene.remove(x.beacon.group); }
    this.scene.remove(this.destBeacon.group);
    this.jobs = [];
    this.current = null;
  }

  place(id: string) { return this.places.find((p) => p.id === id)!; }

  /** Story passengers are placed by the story, not the spawner. */
  spawnStory(def: PassengerDef, fromId: string, toId: string) { return this.spawn(def, this.place(fromId), this.place(toId)); }

  private spawn(def: PassengerDef, from: Place, to: Place, rush = false) {
    const critter = makeCritter(def.kind);
    critter.group.scale.setScalar(1.35); // a little larger than life so they read on a phone
    critter.group.position.copy(from.pos).add(new Vector3((Math.random() - 0.5) * 0.6, 0, (Math.random() - 0.5) * 0.6));
    critter.group.rotation.y = Math.random() * Math.PI * 2;
    this.scene.add(critter.group);
    const beacon = new Beacon(10, 0.5);
    beacon.group.position.copy(from.pos);
    this.scene.add(beacon.group);
    const dist = from.pos.distanceTo(to.pos);
    const lvl = trustLevel(this.j.trust);
    const night = false; // decided at pickup
    const pay = Math.round((5 + dist * 0.12) * fareMul(lvl) * (rush ? 1.6 : 1) * (def.cargo ? 1.5 : 1));
    if (rush) beacon.setColor(0xff4a3a);
    const job: Job = { def, from, to, critter, beacon, state: 'waiting', asked: false, pay, comfort: 100, t: 0, tCarry: 0, lineCD: 0, thrillCD: 0, rush: rush ? Math.round(dist / 9 + 10) : 0, night };
    this.jobs.push(job);
    return job;
  }

  private remove(job: Job) {
    this.scene.remove(job.critter.group);
    this.scene.remove(job.beacon.group);
    this.jobs = this.jobs.filter((x) => x !== job);
  }

  /** Pick the next passenger: a due regular first, otherwise a random animal. */
  private spawnNext(birdPos: Vector3) {
    const lvl = trustLevel(this.j.trust);
    if (this.j.tutorial < 99) return; // the tutorial ride is placed by start()
    const busy = new Set(this.jobs.map((x) => x.from.id));
    const regulars = REGULARS.filter((r) => r.unlock <= lvl && !this.jobs.some((x) => x.def.id === r.id));
    const reg = regulars.find((r) => !(this.j.regulars[r.id]?.met)) ?? (Math.random() < 0.35 ? regulars[Math.floor(Math.random() * regulars.length)] : undefined);
    if (reg && reg.route) {
      const from = this.place(reg.route[0]);
      if (!busy.has(from.id)) { this.spawn(reg, from, this.place(reg.route[1])); return; }
    }
    const pool = this.places.filter((p) => !busy.has(p.id) && p.pos.distanceTo(birdPos) > 12);
    if (pool.length < 2) return;
    const from = pool[Math.floor(Math.random() * pool.length)];
    const dests = this.places.filter((p) => p !== from && p.pos.distanceTo(from.pos) > 18);
    const to = dests[Math.floor(Math.random() * dests.length)];
    const cargo = !!this.ui.cargo?.() && Math.random() < 0.3;
    const r = cargo ? PARCELS[Math.floor(Math.random() * PARCELS.length)] : RANDOMS[Math.floor(Math.random() * RANDOMS.length)];
    const rush = !cargo && lvl >= 3 && !!this.ui.boardOpen?.() && from.pos.distanceTo(to.pos) > 30 && Math.random() < 0.3;
    this.spawn({ ...r, id: `r${Math.random()}`, regular: false, unlock: 1, name: rush ? r.name.replace(/^A /, 'A hurried ') : r.name }, from, to, rush);
  }

  /** First ride: Pip waits at the old pier nest. */
  start() {
    if (this.j.tutorial < 99) {
      this.j.tutorial = 0;
      const pip = REGULARS[0];
      this.spawn(pip, this.place('old pier'), this.place('boat 1'));
      this.ui.goal('Hold Flap to take off');
    }
  }

  near(job: Job, f: Flight) {
    const d = new Vector3(f.pos.x - job.critter.group.position.x, 0, f.pos.z - job.critter.group.position.z).length();
    return d < 6.5 && Math.abs(f.pos.y - job.critter.group.position.y) < 1.6;
  }

  /** Returns the label for the action button, or null. */
  update(dt: number, f: Flight, action: boolean): string | null {
    this.t += dt;
    this.lastBird.copy(f.pos);
    const lvl = trustLevel(this.j.trust);
    for (const job of this.jobs) {
      job.t += dt;
      job.critter.anim(this.t + job.t, job.state === 'leaving' || (job.state === 'waiting' && f.pos.distanceTo(job.critter.group.position) < 12) ? 1 : 0);
      job.beacon.setAlpha(this.guidance && job.state === 'waiting' ? MathUtils.clamp(f.pos.distanceTo(job.from.pos) / 10 - 0.3, 0, 1) : 0);
      if (job.state === 'waiting') {
        // face the pelican when it's close
        const to = f.pos.clone().sub(job.critter.group.position);
        if (to.length() < 10) job.critter.group.rotation.y = MathUtils.damp(job.critter.group.rotation.y, Math.atan2(to.x, to.z), 4, dt);
      }
    }

    // --- carrying a passenger
    if (this.current) {
      const job = this.current;
      job.tCarry += dt;
      job.lineCD -= dt; job.thrillCD -= dt;
      const steep = f.pitch < -0.6 && f.speed > 14;
      if (steep && job.lineCD <= 0) {
        if (job.def.likesThrills && job.def.lines.thrill.length) { this.ui.say(pick(job.def.lines.thrill), f.pos, job.def.name); this.ui.sound('cheer'); job.comfort = Math.min(110, job.comfort + 4); }
        else if (job.def.lines.scared.length) { this.ui.say(pick(job.def.lines.scared), f.pos, job.def.name); this.ui.sound('scared'); }
        job.lineCD = 3.5;
      }
      if (steep && !job.def.likesThrills) job.comfort -= 6 * dt;
      if (job.rush) {
        const left = Math.ceil(job.rush - job.tCarry);
        this.ui.goal(left > 0 ? `Rush! ${left}s to ${job.to.short}` : `Late! Still fly to ${job.to.short}`, false);
      }
      this.destBeacon.group.position.copy(job.to.pos);
      this.destBeacon.setAlpha(this.guidance ? MathUtils.clamp(f.pos.distanceTo(job.to.pos) / 10 - 0.2, 0, 1) : 0);
      if (f.mode === 'perched' && new Vector3(f.pos.x - job.to.pos.x, 0, f.pos.z - job.to.pos.z).length() < 7 && Math.abs(f.pos.y - 0.24 - job.to.pos.y) < 1.8) {
        this.deliver(job, f);
      }
      return null;
    }

    // --- waiting passengers
    let label: string | null = null;
    for (const job of this.jobs) {
      if (job.state !== 'waiting' || f.mode !== 'perched' || !this.near(job, f)) continue;
      label = lvl === 1 && !job.def.regular && !job.asked ? `Ask: need a ride?` : `Pick up ${job.def.name.replace(/^A /, 'the ')}`;
      if (action) this.tryPickup(job, f);
      break;
    }
    if (this.j.tutorial === 1 && f.mode !== 'perched' && f.mode !== 'takeoff') { this.j.tutorial = 2; this.ui.goal('Glide down onto the old pier next to Pip. Slow down to land'); }
    if (this.j.tutorial === 0 && f.mode === 'takeoff') { this.j.tutorial = 1; this.ui.goal(this.touch ? 'Let go of Flap to glide. Drag on the left to steer' : 'Let go of Space to glide. Steer with WASD'); }
    if (this.j.tutorial === 2 && label) { this.j.tutorial = 3; this.ui.goal(this.touch ? 'Tap the orange button to pick up Pip' : 'Press E to pick up Pip'); }

    // remove refused/leaving passengers, and spawn new ones
    for (const job of [...this.jobs]) if (job.state === 'leaving' && job.t > 2.5) this.remove(job);
    this.spawnCD -= dt;
    const maxOpen = lvl >= 2 ? 3 : 2;
    if (!this.quiet && this.spawnCD <= 0 && this.jobs.filter((x) => x.state === 'waiting').length < maxOpen) {
      this.spawnNext(f.pos);
      this.spawnCD = lvl >= 2 ? 6 : 10;
    }
    if (!this.quiet && this.j.tutorial >= 99 && !this.current && !label && this.jobs.length && this.t > this.hintUntil) {
      const nearest = this.jobs.filter((x) => x.state === 'waiting').sort((a, b) => a.from.pos.distanceTo(f.pos) - b.from.pos.distanceTo(f.pos))[0];
      if (nearest) this.ui.goal(`${nearest.def.regular ? nearest.def.name : nearest.def.name.replace(/^A/, 'A')} needs a ride at ${nearest.from.label}`);
    }
    return label;
  }

  private tryPickup(job: Job, f: Flight) {
    const lvl = trustLevel(this.j.trust);
    const refuseChance = job.def.regular || job.def.cargo ? 0 : lvl === 1 ? 0.3 : lvl === 2 ? 0.12 : 0.03;
    if (!job.asked) {
      job.asked = true;
      if (Math.random() < refuseChance) {
        this.ui.say(pick(job.def.lines.refuse), job.critter.group.position, job.def.name);
        this.ui.sound('refuse');
        job.state = 'leaving'; job.t = 0;
        return;
      }
      this.ui.say(pick(job.def.lines.ask), job.critter.group.position, job.def.name);
    }
    job.state = 'carrying';
    this.current = job;
    job.critter.group.visible = false;
    job.beacon.setAlpha(0);
    this.ui.sound('pickup');
    job.night = !!this.ui.isNight?.();
    if (job.night) job.pay = Math.round(job.pay * (this.ui.nightMul?.() ?? 1.25));
    // story passengers say everything they came to say; others pick one line
    const lines = job.def.story ? job.def.lines.pick : [pick(job.def.lines.pick)];
    lines.forEach((l, i) => this.timers.push(window.setTimeout(() => this.ui.say(l, f.pos, job.def.name), 1400 + i * 3600)));
    this.ui.goal(job.rush ? `Rush! ${job.rush}s to ${job.to.short}` : `Fly ${job.def.regular || job.def.story ? job.def.name : job.def.cargo ? job.def.name.replace(/^A /, 'the ') : 'your passenger'} to ${job.to.label}`);
    if (job.rush) this.ui.toast(`Rush job: bonus fare if you make it in ${job.rush}s`);
    else if (job.night) this.ui.toast(`Night flight: +${Math.round(((this.ui.nightMul?.() ?? 1.25) - 1) * 100)}% fare`);
    if (this.j.tutorial < 99) this.j.tutorial = 4;
    const reg = this.j.regulars[job.def.id];
    if (job.def.regular && !reg) this.j.regulars[job.def.id] = { rides: 0, met: true };
  }

  private deliver(job: Job, f: Flight) {
    const dist = job.from.pos.distanceTo(job.to.pos);
    const par = dist / 9 + 8; // seconds for a relaxed direct flight
    const speedK = MathUtils.clamp((par - job.tCarry) / par + 0.5, 0, 1);
    const comfortK = MathUtils.clamp(job.comfort / 100, 0, 1.1);
    const onTime = !job.rush || job.tCarry <= job.rush;
    if (!onTime) job.pay = Math.round(job.pay / 2); // the rush premium is lost
    job.pay = Math.round(job.pay * (this.ui.payMul?.() ?? 1));
    const tip = Math.round(job.pay * 0.5 * comfortK * (0.5 + speedK * 0.5) * job.def.tipMul * (job.def.cargo ? 1 : this.ui.tipMul?.() ?? 1));
    const trustDelta = Math.round(3 + comfortK * 3 + (job.def.regular ? 1 : 0));
    const before = trustLevel(this.j.trust);
    this.j.coins += job.pay + tip;
    this.j.earnedToday += job.pay + tip;
    this.j.trust += trustDelta;
    this.j.deliveries++;
    if (job.def.regular) { const r = (this.j.regulars[job.def.id] ??= { rides: 0, met: true }); r.rides++; }
    // passenger hops out next to the bird
    job.critter.group.visible = true;
    job.critter.group.position.copy(f.pos).add(new Vector3(Math.sin(f.yaw + 1.2) * 0.7, -0.24, Math.cos(f.yaw + 1.2) * 0.7));
    job.state = 'leaving'; job.t = 0;
    this.current = null;
    this.destBeacon.setAlpha(0);
    this.ui.say(pick(job.def.lines.thanks), job.critter.group.position, job.def.name);
    this.ui.delivered?.({ id: job.def.id, rush: !!job.rush, onTime, night: job.night, comfort: job.comfort });
    this.ui.paid(job.pay, tip, job.rush && !onTime ? 'Late, no rush bonus. Tip' : job.comfort > 90 ? (job.def.tipNote ? `Smooth flight tip ${job.def.tipNote}` : 'Smooth flight tip') : job.comfort > 60 ? 'Tip' : 'Bumpy ride, small tip', trustDelta);
    this.ui.sound('coin');
    const after = trustLevel(this.j.trust);
    if (after > before) { this.ui.levelUp(after, TRUST_LEVELS[after - 1].name); this.ui.sound('levelup'); }
    if (this.j.tutorial < 99) { this.j.tutorial = 99; this.ui.goal('Nice! Find your next passenger: look for the orange lights'); }
    else this.ui.goal(this.nextTrustHint());
    this.hintUntil = this.t + 5;
    this.spawnCD = Math.min(this.spawnCD, 2);
  }

  /** A hard knock while carrying: comfort drops; a big one tips the passenger out. */
  bump(f: Flight, speed: number) {
    const job = this.current;
    if (!job) return;
    job.comfort -= speed > 6 ? 30 : 12;
    if (job.lineCD <= 0 && job.def.lines.bump.length) { this.ui.say(pick(job.def.lines.bump), f.pos, job.def.name); job.lineCD = 2; }
    if (speed > 9) this.drop(f);
  }

  splash(f: Flight) {
    const job = this.current;
    if (!job) return;
    job.comfort -= 15;
    if (job.lineCD <= 0 && !job.def.cargo) { this.ui.say(job.def.kind === 'frog' ? 'Refreshing, actually.' : 'I am SOAKED!', f.pos, job.def.name); job.lineCD = 2; }
  }

  /** Passenger falls out: they land safely in the water, but they're angry. */
  drop(f: Flight) {
    const job = this.current;
    if (!job) return;
    this.current = null;
    this.destBeacon.setAlpha(0);
    job.critter.group.visible = true;
    job.critter.group.position.set(f.pos.x, 0.05, f.pos.z);
    job.state = 'leaving'; job.t = 0;
    this.j.trust = Math.max(0, this.j.trust - 5);
    this.ui.say(job.def.cargo ? '(The parcel bobs away on the tide.)' : 'HEY! I can swim, but that is NOT the point!', job.critter.group.position, job.def.name);
    this.ui.sound('drop');
    this.ui.toast('Passenger dropped. Trust −5');
    this.ui.goal('Find another passenger');
    if (this.j.tutorial < 99) {
      // the first ride must always be possible: Pip swims back to the pier
      this.timers.push(window.setTimeout(() => {
        this.remove(job);
        this.spawn(REGULARS[0], this.place('old pier'), this.place('boat 1'));
        this.j.tutorial = 2;
        this.ui.goal('Pip swam back to the old pier. Try again, gently');
      }, 2500));
    }
  }

  private nextTrustHint() {
    const lvl = trustLevel(this.j.trust);
    if (lvl >= MAX_TRUST_LEVEL) return 'Legend! The whole city knows Pelican Air';
    const need = TRUST_LEVELS[lvl].at - this.j.trust;
    return `${need} more trust to become ${TRUST_LEVELS[lvl].name}. Find your next passenger`;
  }

  /** Where the compass should point. */
  target(): { pos: Vector3; label: string } | null {
    if (this.current) return { pos: this.current.to.pos, label: this.current.to.short };
    const w = this.jobs.filter((x) => x.state === 'waiting').sort((a, b) => a.from.pos.distanceToSquared(this.lastBird) - b.from.pos.distanceToSquared(this.lastBird));
    if (!w.length) return null;
    return { pos: w[0].from.pos, label: w[0].from.short };
  }

  waiting() { return this.jobs.filter((x) => x.state === 'waiting').map((x) => ({ pos: x.from.pos, label: x.def.name })); }
}

function pick<T>(a: T[]): T { return a[Math.floor(Math.random() * a.length)]; }
