---
name: procedural-audio
description: Game audio with zero downloads using the Web Audio API - iOS-safe unlock, master/bus gains, noise-based ambience (wind, sea, rain, crowd), synthesised SFX (beats, coins, splashes, UI), parameter automation from gameplay, and when to switch to recorded CC0 samples.
---
# Procedural audio (Web Audio)

## Unlock (iOS requires a user gesture)
```ts
unlock() {
  if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume(); return; }
  try { (navigator as any).audioSession && ((navigator as any).audioSession.type = 'playback'); } catch {}
  const C = window.AudioContext || (window as any).webkitAudioContext; if (!C) return;
  this.ctx = new C(); this.master = this.ctx.createGain(); this.master.connect(this.ctx.destination);
}
```
Call `unlock()` from the first tap/keypress (title screen button). Resume on `visibilitychange` back to visible.

## Buses
master → { music, ambience, sfx, ui } gains, each user-adjustable. Mute = master 0.

## Shared noise buffer
2 s of brown-ish noise (`b = 0.97*b + 0.03*white; d = b*6 + white*0.08`), looped by many sources with different filters/playback rates.

## Ambience beds (always running, gains automated)
- Wind: noise → bandpass (Q 0.6) → gain; gain ∝ speed², filter 250 + speed×45 Hz.
- Sea/river: noise at playbackRate 0.5 → lowpass 520 Hz; louder near the water.
- Rain: noise → highpass 2 kHz + a second band for drops; gain = rain amount.
- Underground: lowpass rumble + random drips (short sine plinks with reverb).
Automate with `param.setTargetAtTime(value, ctx.currentTime, 0.25)` — never set `.value` every frame (zipper noise).

## SFX recipes
- **tone(f0, f1, dur, type, vol, delay)**: oscillator with exponential pitch ramp and exponential gain envelope (attack 15 ms). Coins: triangle arpeggio 784/988/1319 Hz, 80 ms apart. Level-up: C-E-G-C. Refuse: 330→220 triangle.
- **burst(dur, freq, Q, vol)**: noise → bandpass → envelope, random start offset and playbackRate ±15%. Flap: 0.22 s at 260 Hz. Splash: 1.2 kHz + 400 Hz bursts. Dig: short 300–600 Hz bursts with a thud sine at 80 Hz.
- Always randomise pitch/rate a little; repeated identical sounds are tiring.
- Stop sources after use (`o.stop(t + dur + 0.05)`) so nodes get collected.

## Spatial
For world sounds, `PannerNode` (HRTF off on phones; `equalpower`) positioned relative to the camera, or simple stereo pan + distance gain. Update listener position from the camera each frame.

## Music
Procedural music is hard to make good; for real music use CC0/licensed tracks (record in CREDITS.md) streamed with `<audio>` → `MediaElementSource`, crossfading by area/time of day. Until then, gentle generative pads (slow detuned triangles through a lowpass) at low volume beat silence.

## Mixing rules
UI sounds quiet (0.06), rewards brighter, ambience never masks dialogue chimes. Duck ambience 30% during banners. Check on phone speakers: lows under 120 Hz vanish — give important sounds mid content.
