// Pelican flight: easy to fly, heavy and graceful underneath.
// Hold Flap to climb, let go to glide, steer with the stick, Dive to tuck and drop.
// Energy model along the flight path: gravity trades height for speed, drag
// bleeds it off, flapping adds thrust. Ground effect over water lets you skim.
import { Group, MathUtils, Quaternion, Vector3, Euler } from 'three/webgpu';
import type { Pelican } from '../animals/pelican/model';
import type { InputState } from './input';
import { solidTop, type Solid } from '../world/harbor';

export type FlightMode = 'perched' | 'takeoff' | 'flying' | 'landing' | 'swimming';

export interface FlightEvents {
  onLand?(where: Solid | 'water', quality: 'soft' | 'ok' | 'hard'): void;
  onBump?(where: Solid, speed: number): void;
  onSplash?(speed: number): void;
  onPlunge?(speed: number): void;
  onFlapBeat?(): void;
  onTakeoff?(): void;
}

export interface FlightStats { climb: number; stamina: number; speed: number; load: number }

const G = 9.8;
const GK = 0.7;          // how strongly gravity feeds speed along the path
const DRAG = 0.0059;     // quadratic drag: glide trim ≈ 11 m/s, dive tops out ≈ 26 m/s
const THRUST = 3.0;      // flapping thrust (with flap drag: level flapping ≈ 13 m/s)
const STALL = 5.0;

export class Flight {
  /** Container that carries the pelican model; origin at the bird's centre of mass. */
  readonly body = new Group();
  readonly pos = new Vector3();
  readonly vel = new Vector3();
  mode: FlightMode = 'perched';
  speed = 0;
  yaw = 0;          // heading, radians, 0 = +z
  pitch = 0;        // path angle, + = climbing
  bank = 0;
  stamina = 100;
  staminaMax = 100;
  stats: FlightStats = { climb: 1, stamina: 1, speed: 1, load: 0 };
  flapping = false;
  /** Smoothed descent and speed at the last surface contact, for landing quality. */
  lastImpact = 0;
  perchedOn: Solid | null = null;
  private flapPhase = 0;
  private flapAmt = 0;
  private modeT = 0;
  private flapReleased = true;
  private land: { from: Vector3; to: Vector3; on: Solid; q: 'soft' | 'ok' | 'hard'; t: number; yaw: number } | null = null;
  private lastBeat = 0;
  private q = new Quaternion();
  private e = new Euler(0, 0, 0, 'YXZ');

  constructor(private pelican: Pelican, private solids: Solid[], private waterHeight: (x: number, z: number) => number, private ev: FlightEvents = {}) {
    pelican.root.position.set(0, -0.17, 0.05);
    this.body.add(pelican.root);
  }

  get forward() { return new Vector3(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch)); }

  /** Place the bird sitting on a surface (feet at `at`). */
  perch(at: Vector3, yaw: number, on: Solid | null = null) {
    this.pos.copy(at).add(new Vector3(0, 0.24, 0));
    this.yaw = yaw; this.pitch = 0; this.bank = 0; this.speed = 0;
    this.vel.set(0, 0, 0);
    this.mode = 'perched';
    this.perchedOn = on;
    this.modeT = 0;
    this.flapReleased = false;
    this.sync(0);
  }

  takeOff() {
    if (this.mode !== 'perched' && this.mode !== 'swimming') return;
    const fromWater = this.mode === 'swimming';
    this.mode = 'takeoff';
    this.modeT = 0;
    this.perchedOn = null;
    // A heavy bird: a hop and a few hard beats. From water it's a pattering run.
    this.speed = fromWater ? 5.5 : 8;
    this.pitch = fromWater ? 0.1 : 0.3;
    this.ev.onTakeoff?.();
  }

  update(dt: number, inp: InputState) {
    this.modeT += dt;
    if (this.mode === 'perched') return this.updatePerched(dt, inp);
    if (this.mode === 'landing') return this.updateLanding(dt);
    if (this.mode === 'swimming') return this.updateSwimming(dt, inp);

    const st = this.stats;
    const loadK = 1 + st.load * 0.25;
    const takeoff = this.mode === 'takeoff';
    if (takeoff && this.modeT > 0.9) this.mode = 'flying';
    const canFlap = this.stamina > 0.5;
    this.flapping = (inp.flap || takeoff) && canFlap;
    const diving = inp.dive && !takeoff;

    // --- attitude: the stick sets a target path angle; flapping lifts it
    const h = this.pos.y - this.groundBelow();
    const ground = MathUtils.clamp(1 - h / 2.2, 0, 1); // ground effect 0..1
    let targetPitch = -0.1 + inp.steerY * 0.42;
    if (this.flapping) targetPitch += 0.22 * st.climb / loadK;
    if (diving) targetPitch = Math.min(targetPitch, -0.75);
    if (ground > 0 && !diving) targetPitch = Math.max(targetPitch, -0.04 - (1 - ground) * 0.2); // skim instead of ploughing in
    if (this.speed < STALL + 1.5 && !this.flapping) targetPitch = Math.min(targetPitch, -0.35 * (1 - (this.speed - STALL) / 1.5)); // stall: nose drops
    this.pitch = MathUtils.damp(this.pitch, MathUtils.clamp(targetPitch, -1.2, 0.6), diving ? 3 : 2.2, dt);

    // --- turning: bank into the turn, coordinated yaw rate
    const targetBank = inp.steerX * (diving ? 0.5 : 0.85);
    this.bank = MathUtils.damp(this.bank, targetBank, 4, dt);
    const turnRate = (G * Math.tan(this.bank)) / Math.max(this.speed, 6);
    this.yaw -= turnRate * dt * 0.9;

    // --- speed along the path
    const drag = DRAG * (diving ? 0.45 : 1) * (1 - ground * 0.4) * (this.flapping ? 2 : 1);
    let acc = -G * GK * Math.sin(this.pitch) - drag * this.speed * this.speed;
    if (this.flapping) acc += THRUST * st.speed / loadK;
    this.speed = Math.max(0, this.speed + acc * dt);

    // --- stamina: flapping costs, gliding and skimming rest the wings
    if (this.flapping && !takeoff) this.stamina -= 11 * loadK * dt / st.stamina;
    else if (!this.flapping) this.stamina += (4 + ground * 4) * dt;
    this.stamina = MathUtils.clamp(this.stamina, 0, this.staminaMax);

    // --- integrate
    const f = this.forward;
    this.vel.copy(f).multiplyScalar(this.speed);
    if (this.speed < STALL) this.vel.y -= (STALL - this.speed) * 1.2; // mush downward when slow
    this.pos.addScaledVector(this.vel, dt);

    // --- world: soft ceiling, collisions, water
    if (this.pos.y > 60) { this.pos.y = 60; this.pitch = Math.min(this.pitch, 0); }
    this.collide();
    if (this.mode === 'flying' || this.mode === 'takeoff') this.waterContact(dt);

    // --- animation
    const beatRate = takeoff ? 3.6 : 2.9;
    this.flapAmt = MathUtils.damp(this.flapAmt, this.flapping ? 1 : 0, 6, dt);
    if (this.flapAmt > 0.02) this.flapPhase += dt * Math.PI * 2 * beatRate;
    const beat = Math.floor(this.flapPhase / (Math.PI * 2));
    if (this.flapping && beat !== this.lastBeat) this.ev.onFlapBeat?.();
    this.lastBeat = beat;
    const glideFlap = -0.12 + Math.sin(this.modeT * 1.3) * 0.03; // slight dihedral, tiny trims
    const flap = MathUtils.lerp(glideFlap, Math.sin(this.flapPhase), this.flapAmt);
    const fold = diving ? 0.62 : takeoff ? 0.05 : 0;
    this.pelican.updateFlight(dt, { fold, flap, legs: takeoff ? 1 - this.modeT : ground > 0.6 && this.speed < 8 ? 0.8 : 0, pouch: 0, lookYaw: -inp.steerX * 0.35 });
    this.sync(dt);
  }

  private updateLanding(dt: number) {
    const L = this.land!;
    L.t += dt;
    const k = Math.min(1, L.t / 0.45);
    const e = 1 - Math.pow(1 - k, 3);
    this.pos.lerpVectors(L.from, L.to.clone().add(new Vector3(0, 0.24, 0)), e);
    this.pos.y += Math.sin(k * Math.PI) * 0.12;
    this.speed *= Math.exp(-dt * 6);
    this.pitch = MathUtils.damp(this.pitch, 0, 8, dt);
    this.bank = MathUtils.damp(this.bank, 0, 8, dt);
    // wings cupped and beating back to brake, body tipped up
    const flap = Math.sin(L.t * 18) * 0.5 * (1 - k) + 0.35;
    this.pelican.updateFlight(dt, { fold: k * k * 0.6, flap, legs: 1, pouch: 0, lookYaw: 0 });
    this.body.position.copy(this.pos);
    this.e.set(-0.5 * Math.sin(k * Math.PI), this.yaw, 0);
    this.body.quaternion.setFromEuler(this.e);
    if (k >= 1) {
      this.land = null;
      this.perch(L.to, L.yaw, L.on);
      this.ev.onLand?.(L.on, L.q);
    }
  }

  private updatePerched(dt: number, inp: InputState) {
    // Turn on the spot with the stick, take off with Flap.
    if (Math.abs(inp.steerX) > 0.2) this.yaw -= inp.steerX * 1.6 * dt;
    this.pitch = MathUtils.damp(this.pitch, 0, 6, dt);
    this.bank = MathUtils.damp(this.bank, 0, 6, dt);
    this.stamina = Math.min(this.staminaMax, this.stamina + 12 * dt);
    if (!inp.flap) this.flapReleased = true;
    // waddle: push the stick forward to hop along the surface you're on
    const s = this.perchedOn;
    if (s && inp.steerY > 0.35) {
      const nx = this.pos.x + Math.sin(this.yaw) * 1.4 * dt, nz = this.pos.z + Math.cos(this.yaw) * 1.4 * dt;
      if (nx > s.min.x + 0.2 && nx < s.max.x - 0.2 && nz > s.min.z + 0.2 && nz < s.max.z - 0.2 && !this.blocked(nx, nz, solidTop(s, nx) + 0.3, s)) {
        this.pos.x = nx; this.pos.z = nz;
        this.pos.y = solidTop(s, nx) + 0.24 + Math.abs(Math.sin(this.modeT * 9)) * 0.04;
      }
    }
    if (inp.flap && this.flapReleased && this.modeT > 0.35) this.takeOff();
    this.pelican.updateIdle(dt);
    this.sync(dt);
  }

  private updateSwimming(dt: number, inp: InputState) {
    // Paddle around; Flap starts a pattering takeoff run.
    const wh = this.waterHeight(this.pos.x, this.pos.z);
    this.speed = MathUtils.damp(this.speed, Math.max(0, inp.steerY) * 1.4, 2, dt);
    this.yaw -= inp.steerX * 1.4 * dt;
    this.pos.x += Math.sin(this.yaw) * this.speed * dt;
    this.pos.z += Math.cos(this.yaw) * this.speed * dt;
    this.pos.y = MathUtils.damp(this.pos.y, wh + 0.12, 8, dt);
    this.pitch = MathUtils.damp(this.pitch, 0, 4, dt);
    this.bank = MathUtils.damp(this.bank, 0, 4, dt);
    this.stamina = Math.min(this.staminaMax, this.stamina + 8 * dt);
    if (!inp.flap) this.flapReleased = true;
    if (inp.flap && this.flapReleased && this.modeT > 0.4) this.takeOff();
    this.pelican.updateIdle(dt);
    this.sync(dt);
  }

  /** Would standing at (x, z) at height y put the bird inside another solid? */
  private blocked(x: number, z: number, y: number, except: Solid | null) {
    for (const s of this.solids) {
      if (s === except) continue;
      if (x > s.min.x - 0.2 && x < s.max.x + 0.2 && z > s.min.z - 0.2 && z < s.max.z + 0.2 && y < solidTop(s, x) && y > s.min.y) return true;
    }
    return false;
  }

  private groundBelow() {
    let g = this.waterHeight(this.pos.x, this.pos.z);
    for (const s of this.solids) {
      if (this.pos.x > s.min.x && this.pos.x < s.max.x && this.pos.z > s.min.z && this.pos.z < s.max.z) g = Math.max(g, solidTop(s, this.pos.x));
    }
    return g;
  }

  private collide() {
    const r = 0.35;
    const p = this.pos;
    for (const s of this.solids) {
      if (p.x < s.min.x - r || p.x > s.max.x + r || p.z < s.min.z - r || p.z > s.max.z + r) continue;
      const top = solidTop(s, p.x);
      if (p.y > top + 0.25 || p.y < s.min.y - r) continue;
      const descent = -this.vel.y;
      const comingFromAbove = p.y > top - 0.35 && this.vel.y <= 0.5;
      if (comingFromAbove) {
        // touch down on top if slow and shallow enough, else bounce off
        // a stalled bird that drops onto a surface just lands (hard), rather than bouncing forever
        const stalled = this.speed < STALL + 1;
        const canLand = s.land && this.speed < 13 && (descent < 4.5 || stalled) && this.mode !== 'takeoff';
        if (canLand) {
          const q = this.speed < 8 && descent < 2 ? 'soft' : descent < 3.2 ? 'ok' : stalled && descent < 7 ? 'ok' : 'hard';
          this.lastImpact = descent;
          // flare: a short glide-in with wings cupped and feet forward, then settle
          const to = new Vector3(p.x, top, p.z).addScaledVector(new Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)), Math.min(0.9, this.speed * 0.06));
          to.x = MathUtils.clamp(to.x, s.min.x + 0.15, s.max.x - 0.15);
          to.z = MathUtils.clamp(to.z, s.min.z + 0.15, s.max.z - 0.15);
          to.y = solidTop(s, to.x);
          if (this.blocked(to.x, to.z, to.y + 0.3, s)) to.set(p.x, top, p.z);
          this.land = { from: p.clone(), to, on: s, q, t: 0, yaw: this.yaw };
          this.mode = 'landing';
          this.modeT = 0;
          return;
        }
        if (this.mode === 'takeoff') { p.y = top + 0.26; continue; }
        p.y = top + 0.26;
        this.pitch = Math.max(this.pitch, 0.25);
        this.speed *= 0.7;
        if (descent > 2) this.ev.onBump?.(s, this.speed);
        continue;
      }
      // side hit: push out along the shallowest axis and turn away
      const dx0 = p.x - (s.min.x - r), dx1 = s.max.x + r - p.x, dz0 = p.z - (s.min.z - r), dz1 = s.max.z + r - p.z;
      const m = Math.min(dx0, dx1, dz0, dz1);
      if (m === dx0) p.x = s.min.x - r; else if (m === dx1) p.x = s.max.x + r; else if (m === dz0) p.z = s.min.z - r; else p.z = s.max.z + r;
      const hitSpeed = this.speed;
      this.yaw += Math.PI * 0.6 * (Math.random() < 0.5 ? -1 : 1);
      this.speed *= 0.35;
      this.pitch = 0.1;
      this.ev.onBump?.(s, hitSpeed);
    }
  }

  private waterContact(dt: number) {
    const wh = this.waterHeight(this.pos.x, this.pos.z);
    if (this.pos.y > wh + 0.18) return;
    const descent = -this.vel.y;
    if (this.pitch < -0.4 && this.speed > 8) {
      // plunge dive: in head first like a real brown pelican, bob up sitting on the water
      this.mode = 'swimming';
      this.modeT = 0;
      this.flapReleased = false;
      this.pos.y = wh - 0.1;
      const sp = this.speed;
      this.speed = 0.5;
      this.pitch = 0;
      this.ev.onPlunge?.(sp);
      return;
    }
    if (this.speed < 10 && descent < 3) {
      // a proper water landing: feet first, skid to a stop
      this.mode = 'swimming';
      this.modeT = 0;
      this.flapReleased = false;
      this.pos.y = wh + 0.12;
      this.speed = Math.min(this.speed, 2);
      this.lastImpact = descent;
      this.ev.onLand?.('water', descent < 1.5 ? 'soft' : 'ok');
    } else {
      // too fast: bounce off the surface with a splash
      this.pos.y = wh + 0.2;
      this.pitch = Math.max(this.pitch, 0.18);
      this.speed *= 0.82 - Math.min(0.3, dt);
      this.ev.onSplash?.(this.speed);
    }
  }

  /** Copy state into the scene graph. */
  private sync(_dt: number) {
    this.body.position.copy(this.pos);
    // body pitches with the path (a little less than the path when climbing hard)
    const bodyPitch = this.mode === 'flying' || this.mode === 'takeoff' ? this.pitch * 0.8 : 0;
    this.e.set(-bodyPitch, this.yaw, this.bank);
    this.q.setFromEuler(this.e);
    this.body.quaternion.copy(this.q);
  }
}
