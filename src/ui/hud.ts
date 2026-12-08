// In-game HUD (design doc "UI and HUD"): goal line top centre, Coins top right,
// stamina ring bottom left, compass strip, speech bubbles in the world,
// pay popups and level-up banners. Everything fades when nothing changes.
import { PerspectiveCamera, Vector3 } from 'three/webgpu';

interface Bubble { el: HTMLElement; at: Vector3; who?: string; t: number; life: number }

export class HUD {
  readonly root: HTMLElement;
  private goalEl: HTMLElement;
  private coinsEl: HTMLElement;
  private todayEl: HTMLElement;
  private trustEl: HTMLElement;
  private trustBar: HTMLElement;
  private ring: SVGCircleElement;
  private ringWrap: HTMLElement;
  private compass: HTMLElement;
  private compassMark: HTMLElement;
  private compassLabel: HTMLElement;
  private bubbles: Bubble[] = [];
  private coinShown = 0;
  private coinTarget = 0;
  private goalT = 0;
  onPause: () => void = () => {};

  constructor() {
    this.root = document.createElement('div');
    this.root.className = 'hud';
    this.root.innerHTML = `
      <div class="hud-goal glass"><span></span></div>
      <button type="button" class="hud-menu glass" aria-label="Pause menu">☰</button>
      <div class="hud-coins"><b>0</b><small>Coins</small><i></i></div>
      <div class="hud-trust"><span>Stranger</span><div class="bar"><i></i></div></div>
      <div class="hud-compass" aria-hidden="true"><div class="ticks"></div><div class="mark"><span></span></div></div>
      <div class="hud-stamina" aria-label="Stamina">
        <svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="18" class="bg"/><circle cx="22" cy="22" r="18" class="fg"/></svg>
        <span>Stamina</span>
      </div>
      <div class="hud-bubbles"></div>
      <div class="hud-pay" hidden></div>
      <div class="hud-banner" hidden></div>
      <div class="hud-toast" hidden></div>`;
    document.body.appendChild(this.root);
    const q = (s: string) => this.root.querySelector(s) as HTMLElement;
    this.goalEl = q('.hud-goal span');
    this.coinsEl = q('.hud-coins b');
    this.todayEl = q('.hud-coins i');
    this.trustEl = q('.hud-trust span');
    this.trustBar = q('.hud-trust .bar i');
    this.ring = this.root.querySelector('.hud-stamina .fg') as SVGCircleElement;
    this.ringWrap = q('.hud-stamina');
    this.compass = q('.hud-compass');
    this.compassMark = q('.hud-compass .mark');
    this.compassLabel = q('.hud-compass .mark span');
    q('.hud-menu').addEventListener('click', () => this.onPause());
    // compass ticks: N E S W every 90°, minor every 30°
    const ticks = q('.hud-compass .ticks');
    for (let d = -180; d <= 540; d += 30) {
      const t = document.createElement('i');
      const n = ((d % 360) + 360) % 360;
      t.textContent = n === 0 ? 'N' : n === 90 ? 'E' : n === 180 ? 'S' : n === 270 ? 'W' : '';
      t.dataset.deg = String(d);
      ticks.appendChild(t);
    }
  }

  setVisible(v: boolean) { this.root.hidden = !v; }

  goal(text: string, flash = true) {
    if (this.goalEl.textContent === text) return;
    this.goalEl.textContent = text;
    if (!flash) { this.goalT = 0; return; }
    this.goalEl.parentElement!.classList.remove('flash');
    void this.goalEl.offsetWidth;
    this.goalEl.parentElement!.classList.add('flash');
    this.goalT = 0;
  }

  setCoins(c: number, today: number, instant = false) {
    this.coinTarget = c;
    if (instant) this.coinShown = c;
    this.todayEl.textContent = today > 0 ? `+${today} today` : '';
  }

  setTrust(points: number, level: number, name: string, nextAt: number | null, prevAt: number) {
    this.trustEl.textContent = `Trust ${level} · ${name}`;
    const k = nextAt ? (points - prevAt) / (nextAt - prevAt) : 1;
    this.trustBar.style.width = `${Math.round(Math.min(1, Math.max(0, k)) * 100)}%`;
  }

  /** Bubble that follows a point in the world. */
  say(text: string, at: Vector3, who?: string) {
    const el = document.createElement('div');
    el.className = 'bubble';
    el.innerHTML = who ? `<b></b><span></span>` : `<span></span>`;
    if (who) (el.querySelector('b') as HTMLElement).textContent = who;
    (el.querySelector('span') as HTMLElement).textContent = text;
    this.root.querySelector('.hud-bubbles')!.appendChild(el);
    // one bubble per speaker, and at most 2 on a phone screen
    for (const b of [...this.bubbles]) if (who && b.who === who) { b.el.remove(); this.bubbles.splice(this.bubbles.indexOf(b), 1); }
    while (this.bubbles.length >= 2) { const b = this.bubbles.shift()!; b.el.remove(); }
    this.bubbles.push({ el, at, who, t: 0, life: 2.6 + text.length * 0.045 });
  }

  paid(base: number, tip: number, note: string, trust: number) {
    const el = this.root.querySelector('.hud-pay') as HTMLElement;
    el.innerHTML = `<b>+${base + tip}</b><span>Fare ${base}${tip ? ` · ${note} ${tip}` : ''}</span><small>Trust +${trust}</small>`;
    el.hidden = false;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    clearTimeout((el as any)._t);
    (el as any)._t = setTimeout(() => (el.hidden = true), 3200);
    // coins fly from the payout up into the counter
    const to = this.coinsEl.getBoundingClientRect();
    const from = el.getBoundingClientRect();
    for (let i = 0; i < 7; i++) {
      const c = document.createElement('i');
      c.className = 'flycoin';
      const x0 = from.left + from.width / 2 + (Math.random() - 0.5) * 60, y0 = from.top + 30;
      c.style.left = `${x0}px`; c.style.top = `${y0}px`;
      this.root.appendChild(c);
      const dx = to.left + to.width / 2 - x0, dy = to.top + 10 - y0;
      c.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${dx * 0.3}px, ${dy * 0.2 - 40}px) scale(1.1)`, opacity: 1, offset: 0.35 }, { transform: `translate(${dx}px, ${dy}px) scale(0.6)`, opacity: 0.2 }],
        { duration: 900 + i * 70, delay: 350 + i * 60, easing: 'cubic-bezier(.5,0,.6,1)', fill: 'both' }).onfinish = () => c.remove();
    }
  }

  banner(title: string, sub: string) {
    const el = this.root.querySelector('.hud-banner') as HTMLElement;
    el.innerHTML = `<small>${sub}</small><b></b>`;
    (el.querySelector('b') as HTMLElement).textContent = title;
    el.hidden = false;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    clearTimeout((el as any)._t);
    (el as any)._t = setTimeout(() => (el.hidden = true), 3600);
  }

  toast(text: string) {
    const el = this.root.querySelector('.hud-toast') as HTMLElement;
    el.textContent = text;
    el.hidden = false;
    clearTimeout((el as any)._t);
    (el as any)._t = setTimeout(() => (el.hidden = true), 2600);
  }

  update(dt: number, cam: PerspectiveCamera, o: { stamina: number; staminaMax: number; heading: number; target: { pos: Vector3; label: string } | null; birdPos: Vector3 }) {
    // coins count up
    if (this.coinShown !== this.coinTarget) {
      const d = this.coinTarget - this.coinShown;
      this.coinShown += Math.sign(d) * Math.max(1, Math.ceil(Math.abs(d) * dt * 4));
      if (Math.sign(this.coinTarget - this.coinShown) !== Math.sign(d)) this.coinShown = this.coinTarget;
    }
    this.coinsEl.textContent = String(this.coinShown);

    // stamina ring (fades when full)
    const k = o.stamina / o.staminaMax;
    const C = 2 * Math.PI * 18;
    this.ring.style.strokeDasharray = `${C}`;
    this.ring.style.strokeDashoffset = `${C * (1 - k)}`;
    this.ring.classList.toggle('low', k < 0.25);
    this.ringWrap.classList.toggle('full', k > 0.985);

    // compass: heading in degrees, 0 = north (-z)
    const headingDeg = ((180 - (o.heading * 180) / Math.PI) % 360 + 360) % 360;
    const W = this.compass.clientWidth || 220;
    const pxPerDeg = W / 120;
    this.compass.querySelectorAll<HTMLElement>('.ticks i').forEach((t) => {
      const d = Number(t.dataset.deg);
      let rel = d - headingDeg;
      rel = ((rel + 540) % 360) - 180;
      t.style.transform = `translateX(${W / 2 + rel * pxPerDeg}px)`;
      t.style.opacity = Math.abs(rel) > 58 ? '0' : '1';
    });
    if (o.target) {
      const dx = o.target.pos.x - o.birdPos.x, dz = o.target.pos.z - o.birdPos.z;
      const tDeg = ((180 - (Math.atan2(dx, dz) * 180) / Math.PI) % 360 + 360) % 360;
      let rel = ((tDeg - headingDeg + 540) % 360) - 180;
      const clamped = Math.max(-56, Math.min(56, rel));
      this.compassMark.style.transform = `translateX(${W / 2 + clamped * pxPerDeg}px)`;
      this.compassMark.classList.toggle('edge', Math.abs(rel) > 56);
      const dist = Math.round(Math.hypot(dx, dz));
      this.compassLabel.textContent = `${o.target.label} · ${dist} m`;
      this.compassMark.hidden = false;
    } else this.compassMark.hidden = true;

    // goal line fades after a while unchanged
    this.goalT += dt;
    this.goalEl.parentElement!.classList.toggle('dim', this.goalT > 8);

    // bubbles follow their anchor
    const w = innerWidth, h = innerHeight;
    const v = new Vector3();
    for (const b of [...this.bubbles]) {
      b.t += dt;
      if (b.t > b.life) { b.el.remove(); this.bubbles.splice(this.bubbles.indexOf(b), 1); continue; }
      v.copy(b.at).add(new Vector3(0, 0.7, 0)).project(cam);
      const off = v.z > 1;
      const x = Math.max(122, Math.min(w - 122, (v.x * 0.5 + 0.5) * w));
      const y = Math.max(300, Math.min(h - 220, (-v.y * 0.5 + 0.5) * h));
      b.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
      b.el.style.opacity = off ? '0' : String(Math.min(1, (b.life - b.t) * 3, b.t * 6));
    }
  }
}
