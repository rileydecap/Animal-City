// Procedural audio (no downloads): wind that rises with speed, wingbeats, water,
// soft UI chimes. Starts on the first tap (iOS needs a user gesture).
export type Sfx = 'flap' | 'pickup' | 'coin' | 'refuse' | 'drop' | 'levelup' | 'cheer' | 'scared' | 'splash' | 'bump' | 'land' | 'ui';

export class Audio {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private windGain!: GainNode;
  private windFilter!: BiquadFilterNode;
  private seaGain!: GainNode;
  private noise!: AudioBuffer;
  volume = 0.8;
  muted = false;

  /** Call from a user gesture. */
  unlock() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume(); return; }
    try { (navigator as any).audioSession && ((navigator as any).audioSession.type = 'playback'); } catch { /* not supported */ }
    const C = (window.AudioContext || (window as any).webkitAudioContext) as typeof AudioContext;
    if (!C) return;
    const ctx = new C();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    this.master.connect(ctx.destination);
    // shared noise buffer
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    let b = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b = 0.97 * b + 0.03 * w; d[i] = b * 6 + w * 0.08; }
    // wind bed
    const wind = ctx.createBufferSource(); wind.buffer = this.noise; wind.loop = true;
    this.windFilter = ctx.createBiquadFilter(); this.windFilter.type = 'bandpass'; this.windFilter.frequency.value = 400; this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    wind.connect(this.windFilter).connect(this.windGain).connect(this.master); wind.start();
    // gentle sea: low-passed noise with a slow swell
    const sea = ctx.createBufferSource(); sea.buffer = this.noise; sea.loop = true; sea.playbackRate.value = 0.5;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520;
    this.seaGain = ctx.createGain(); this.seaGain.gain.value = 0.05;
    sea.connect(lp).connect(this.seaGain).connect(this.master); sea.start();
  }

  setVolume(v: number) { this.volume = v; if (this.ctx) this.master.gain.value = this.muted ? 0 : v; }

  /** Per-frame: wind follows airspeed, sea gets louder near the water. */
  update(speed: number, heightAboveWater: number, flying: boolean) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const w = flying ? Math.min(0.5, 0.04 + Math.pow(speed / 24, 2) * 0.45) : 0.02;
    this.windGain.gain.setTargetAtTime(w, t, 0.25);
    this.windFilter.frequency.setTargetAtTime(250 + speed * 45, t, 0.3);
    this.seaGain.gain.setTargetAtTime(0.03 + Math.max(0, 1 - heightAboveWater / 12) * 0.07, t, 0.5);
  }

  private tone(f0: number, f1: number, dur: number, type: OscillatorType, vol: number, delay = 0) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }

  private burst(dur: number, freq: number, q: number, vol: number, delay = 0) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const s = ctx.createBufferSource(); s.buffer = this.noise; s.playbackRate.value = 1 + Math.random() * 0.3;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }

  play(name: Sfx) {
    if (!this.ctx) return;
    switch (name) {
      case 'flap': this.burst(0.22, 260, 0.8, 0.35); break;
      case 'pickup': this.tone(420, 180, 0.18, 'sine', 0.25); this.tone(300, 520, 0.14, 'triangle', 0.12, 0.16); break;
      case 'coin': [784, 988, 1319].forEach((f, i) => this.tone(f, f, 0.32, 'triangle', 0.12, i * 0.08)); break;
      case 'levelup': [523, 659, 784, 1047].forEach((f, i) => this.tone(f, f * 1.002, 0.6, 'triangle', 0.13, i * 0.12)); break;
      case 'refuse': this.tone(330, 220, 0.25, 'triangle', 0.1); break;
      case 'drop': this.tone(600, 120, 0.5, 'sine', 0.15); this.burst(0.6, 900, 0.5, 0.25, 0.35); break;
      case 'cheer': this.tone(900, 1600, 0.15, 'sine', 0.06); this.tone(1100, 1900, 0.12, 'sine', 0.05, 0.12); break;
      case 'scared': this.tone(1500, 1100, 0.18, 'sine', 0.06); break;
      case 'splash': this.burst(0.7, 1200, 0.4, 0.5); this.burst(0.4, 400, 0.6, 0.3); break;
      case 'bump': this.tone(140, 60, 0.2, 'sine', 0.35); this.burst(0.15, 300, 1, 0.3); break;
      case 'land': this.burst(0.18, 500, 1.2, 0.2); break;
      case 'ui': this.tone(660, 660, 0.08, 'sine', 0.06); break;
    }
  }
}
