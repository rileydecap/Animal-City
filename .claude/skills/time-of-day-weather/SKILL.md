---
name: time-of-day-weather
description: A single environment-state object for time of day and weather (sun path, colours, fog, rain, wetness) that drives sky, lights, water, materials and gameplay through shared uniforms, with eased transitions and a settle() for screenshots.
---
# Time of day and weather

One object owns time and weather. Everything else *reads* it. Never let the sky, the water and the materials each keep their own clock.

## The state object
```ts
export class EnvironmentState {
  hour = 6.6; timeScale = 0;            // 0 = frozen (photo mode/tests), 1 = game speed
  weather: 'clear' | 'fog' | 'rain' = 'clear';
  fog = 0; rain = 0; wetness = 0; cloudCover = 0.35;   // eased 0..1
  sunDir = new Vector3(); moonDir = new Vector3(); sunColor = new Color(); sunIntensity = 1;
  daylight = 1;                          // 0 night .. 1 day, smoothstep on sun elevation
  fogColor = new Color(); skyVersion = 0;
  update(dt) {
    this.hour = (this.hour + dt * this.timeScale * 24 / DAY_SECONDS) % 24;
    const k = 1 - Math.exp(-dt * 0.6);                 // frame-rate independent easing
    this.fog += (target.fog - this.fog) * k; /* rain, cloud likewise */
    const wet = this.rain > 0.1 ? 1 : 0;               // wet fast (0.5/s), dry slowly (0.05/s)
    this.wetness += (wet - this.wetness) * (1 - Math.exp(-dt * (wet ? 0.5 : 0.05)));
    this.computeSun(); this.maybeBumpSkyVersion();
  }
  settle() { const ts = this.timeScale; this.timeScale = 0; for (let i = 0; i < 600; i++) this.update(0.1); this.timeScale = ts; }
}
export const env = new EnvironmentState();
```
`settle()` snaps eased values to their targets: call it after setting hour/weather for screenshots and on load.

## Sun path and colours
- `dayFrac = (hour - sunrise) / (sunset - sunrise)`; `elev = sin(dayFrac·π)·maxElev - 4°`; azimuth sweeps east → south → west. Choose the max elevation and azimuth so the hero location gets **backlit golden hour** in the key shots.
- `h = sunDir.y`; `daylight = smoothstep(h, -0.12, 0.12)`.
- Sun colour: amber (1, 0.42, 0.16) at the horizon → (1, 0.78, 0.55) → warm white (1, 0.96, 0.9) high; lerp toward grey (0.75, 0.78, 0.82) by overcast.
- Intensity: `smoothstep(h, -0.04, 0.1) * (5.5 - overcast*4) * (1 - fog*0.45)`.
- Fog colour: day (0.72, 0.78, 0.84) → dawn (0.95, 0.72, 0.55) near horizon → night (0.035, 0.05, 0.08).

## Pushing to shaders (once per frame)
```ts
uWetness.value = env.wetness; uRain.value = env.rain; uFog.value = env.fog; uDaylight.value = env.daylight;
uSunDir.value.copy(env.sunDir); uSunColor.value.copy(env.sunColor).multiplyScalar(Math.min(1.5, env.sunIntensity / 2.2));
uFogColor.value.copy(env.fogColor);
```
Materials use these: wet surfaces darken and get glossier (`roughness *= 1 - wetness*0.6`, albedo `*= 1 - wetness*0.35`), puddles in low spots, fur clumps, lamps turn on at `daylight < 0.3`.

## Exposure follows light, like a camera
`targetExp = lerp(1.5 /*night*/, 0.42 /*day*/, daylight) * (1 + fog*0.1)`; ease with `1 - exp(-dt*2)`. Without this nights are black or days are blown out.

## Game-clock rules
- Pick a real-time day length (Animal City: 24 real minutes). Store `hour` in the save so night isn't lost on reload.
- Gameplay hooks read `env.hour` (night fares, shops closed, crew shifts). Use *play time*, not wall clock, for anything that pays out, so pausing pauses it and nothing can be exploited by changing the device clock.
- Debug: `?hour=19.5` freezes the clock at that time; `?weather=rain`.

## Weather variety
Each weather has targets (fog, rain, cloud). Change weather on a timer (every 1–3 game hours, 70% clear) and *ease*; never snap during play. Rain: GPU streaks around the camera (see `gpu-particles-effects`), wetness on materials, rougher water reflections, louder ambient audio.
