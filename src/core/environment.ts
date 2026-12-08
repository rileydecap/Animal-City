// Time of day and weather: the single source of truth that the sky, sun,
// water, fog, rain and materials read from every frame.
import { Color, MathUtils, Vector3 } from 'three/webgpu';

export type Weather = 'clear' | 'fog' | 'rain';

/** Hours, 0..24. One in-game day is 24 real minutes (design doc). */
export const DAY_SECONDS = 24 * 60;

const ZENITH = new Vector3(0, 1, 0);

export class EnvironmentState {
  hour = 6.6;
  timeScale = 0; // 0 = frozen (photo mode); 1 = real game speed
  weather: Weather = 'clear';

  /** Smoothed 0..1 amounts, eased toward the target weather. */
  fog = 0;
  rain = 0;
  wetness = 0;
  cloudCover = 0.35;

  readonly sunDir = new Vector3();
  readonly moonDir = new Vector3();
  readonly sunColor = new Color();
  sunIntensity = 1;
  /** 0 at night, 1 in full day. */
  daylight = 1;
  readonly fogColor = new Color();
  readonly ambientTint = new Color();

  /** Bumped whenever the sky changes enough to re-bake the environment map. */
  skyVersion = 0;
  private lastBake = { hour: -99, fog: -1, rain: -1 };

  update(dt: number) {
    this.hour = (this.hour + (dt * this.timeScale * 24) / DAY_SECONDS) % 24;

    const target = {
      fog: this.weather === 'fog' ? 1 : this.weather === 'rain' ? 0.45 : 0,
      rain: this.weather === 'rain' ? 1 : 0,
      cloud: this.weather === 'rain' ? 0.92 : this.weather === 'fog' ? 0.6 : 0.35,
    };
    const k = 1 - Math.exp(-dt * 0.6);
    this.fog += (target.fog - this.fog) * k;
    this.rain += (target.rain - this.rain) * k;
    this.cloudCover += (target.cloud - this.cloudCover) * k;
    // Surfaces get wet quickly in rain and dry slowly afterwards.
    const wetTarget = this.rain > 0.1 ? 1 : 0;
    this.wetness += (wetTarget - this.wetness) * (1 - Math.exp(-dt * (wetTarget ? 0.5 : 0.05)));

    this.computeSun();

    const b = this.lastBake;
    // re-bake often around dawn and dusk when the sky changes fast, rarely otherwise
    const h = this.hour, fast = (h > 4.5 && h < 8) || (h > 17 && h < 21);
    if (Math.abs(b.hour - this.hour) > (fast ? 0.08 : 0.3) || Math.abs(b.fog - this.fog) > 0.05 || Math.abs(b.rain - this.rain) > 0.05) {
      b.hour = this.hour; b.fog = this.fog; b.rain = this.rain;
      this.skyVersion++;
    }
  }

  /** Snap the eased values to the weather target (used for screenshots and loading). */
  settle() {
    const ts = this.timeScale;
    this.timeScale = 0;
    for (let i = 0; i < 600; i++) this.update(0.1);
    this.timeScale = ts;
  }

  private computeSun() {
    // Simple, plausible sun path for a late-summer harbor: sunrise ~6:00, sunset ~20:00.
    const dayFrac = (this.hour - 6) / 14; // 0 at sunrise, 1 at sunset
    const elev = Math.sin(dayFrac * Math.PI) * MathUtils.degToRad(62) - MathUtils.degToRad(4);
    const azim = MathUtils.degToRad(95 - dayFrac * 190); // east (+x) -> south over the water (+z) -> west
    this.sunDir.set(Math.cos(elev) * Math.sin(azim), Math.sin(elev), Math.cos(elev) * Math.cos(azim)).normalize();
    this.moonDir.set(-this.sunDir.x * 0.6 + 0.2, Math.max(0.35, -this.sunDir.y), -this.sunDir.z * 0.6).normalize();

    const h = this.sunDir.dot(ZENITH); // sin(elevation)
    this.daylight = MathUtils.smoothstep(h, -0.12, 0.12);

    // Sun colour: deep amber at the horizon, warm white high up. Clouds desaturate it.
    const low = new Color(1.0, 0.42, 0.16);
    const mid = new Color(1.0, 0.78, 0.55);
    const high = new Color(1.0, 0.96, 0.9);
    const t1 = MathUtils.smoothstep(h, 0.0, 0.18);
    const t2 = MathUtils.smoothstep(h, 0.18, 0.6);
    this.sunColor.copy(low).lerp(mid, t1).lerp(high, t2);
    const overcast = MathUtils.clamp((this.cloudCover - 0.35) / 0.6, 0, 1);
    this.sunColor.lerp(new Color(0.75, 0.78, 0.82), overcast * 0.7);
    this.sunIntensity = MathUtils.smoothstep(h, -0.04, 0.1) * (5.5 - overcast * 4) * (1 - this.fog * 0.45);

    // Fog colour follows the sky near the horizon.
    const fogDay = new Color(0.72, 0.78, 0.84);
    const fogDawn = new Color(0.95, 0.72, 0.55);
    const fogNight = new Color(0.035, 0.05, 0.08);
    const horizonWarmth = 1 - MathUtils.smoothstep(h, 0.05, 0.35);
    this.fogColor.copy(fogDay).lerp(fogDawn, horizonWarmth * (1 - overcast * 0.6)).lerp(fogNight, 1 - this.daylight);
    this.ambientTint.copy(this.fogColor);
  }
}

export const env = new EnvironmentState();
