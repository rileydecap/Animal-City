// Unified input: keyboard, gamepad and touch (iPhone portrait first).
// Touch layout: drag anywhere on the left 55% of the screen for a floating stick;
// big Flap button bottom-right (hold), Dive above it, contextual Action button.

export interface InputState {
  steerX: number;  // -1 left .. 1 right
  steerY: number;  // -1 nose down .. 1 nose up
  flap: boolean;   // held
  dive: boolean;   // held
  action: boolean; // edge-triggered this frame
  pause: boolean;  // edge-triggered
  usingTouch: boolean;
}

export class Input {
  readonly state: InputState = { steerX: 0, steerY: 0, flap: false, dive: false, action: false, pause: false, usingTouch: false };
  private keys = new Set<string>();
  private actionQueued = false;
  private pauseQueued = false;
  private stickId: number | null = null;
  private stickOrigin = { x: 0, y: 0 };
  private stickVec = { x: 0, y: 0 };
  private flapTouch = false;
  private diveTouch = false;
  readonly el: HTMLElement;
  private knob: HTMLElement;
  private base: HTMLElement;
  private actionBtn: HTMLButtonElement;
  enabled = true;

  constructor(private canvas: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'touch-ui';
    this.el.innerHTML = `
      <div class="stick-base" aria-hidden="true"><div class="stick-knob"></div></div>
      <button type="button" class="tbtn dive" aria-label="Dive">Dive</button>
      <button type="button" class="tbtn flap" aria-label="Flap (hold)">Flap</button>
      <button type="button" class="tbtn action" aria-label="Action" hidden></button>`;
    document.body.appendChild(this.el);
    this.base = this.el.querySelector('.stick-base')!;
    this.knob = this.el.querySelector('.stick-knob')!;
    this.actionBtn = this.el.querySelector('.action')!;

    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      if (e.code === 'KeyE' || e.code === 'Enter') this.actionQueued = true;
      if (e.code === 'Escape' || e.code === 'KeyP') this.pauseQueued = true;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      this.state.usingTouch = false;
      document.body.classList.remove('touch');
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());

    const hold = (btn: Element, set: (v: boolean) => void) => {
      btn.addEventListener('pointerdown', (e) => { e.preventDefault(); (btn as HTMLElement).setPointerCapture((e as PointerEvent).pointerId); set(true); btn.classList.add('on'); });
      const up = () => { set(false); btn.classList.remove('on'); };
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('lostpointercapture', up);
    };
    hold(this.el.querySelector('.flap')!, (v) => (this.flapTouch = v));
    hold(this.el.querySelector('.dive')!, (v) => (this.diveTouch = v));
    this.actionBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); this.actionQueued = true; });

    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse') { this.state.usingTouch = true; document.body.classList.add('touch'); }
      if (!this.enabled || e.pointerType === 'mouse') return;
      if (this.stickId === null && e.clientX < innerWidth * 0.55) {
        this.stickId = e.pointerId;
        this.stickOrigin = { x: e.clientX, y: e.clientY };
        this.stickVec = { x: 0, y: 0 };
        this.base.style.transform = `translate(${e.clientX - 60}px, ${e.clientY - 60}px)`;
        this.base.classList.add('on');
        this.knob.style.transform = 'translate(0px, 0px)';
      }
    });
    addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.stickId) return;
      const R = 54;
      let dx = e.clientX - this.stickOrigin.x, dy = e.clientY - this.stickOrigin.y;
      const d = Math.hypot(dx, dy);
      if (d > R) {
        // drag the origin along so the stick never "sticks" at the rim
        this.stickOrigin.x += (dx / d) * (d - R);
        this.stickOrigin.y += (dy / d) * (d - R);
        this.base.style.transform = `translate(${this.stickOrigin.x - 60}px, ${this.stickOrigin.y - 60}px)`;
        dx = (dx / d) * R; dy = (dy / d) * R;
      }
      this.stickVec = { x: dx / R, y: dy / R };
      this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId !== this.stickId) return;
      this.stickId = null;
      this.stickVec = { x: 0, y: 0 };
      this.base.classList.remove('on');
    };
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
    if (matchMedia('(pointer: coarse)').matches) { this.state.usingTouch = true; document.body.classList.add('touch'); }
  }

  /** Show or hide the contextual action button ("Pick up Pip", "Land", ...). */
  setAction(label: string | null) {
    if (!label) { this.actionBtn.hidden = true; return; }
    if (this.actionBtn.textContent !== label) this.actionBtn.textContent = label;
    this.actionBtn.hidden = false;
  }

  /** Rename the two hold buttons (the mole uses Dig / Sense). */
  setLabels(main: string, second: string) {
    const f = this.el.querySelector<HTMLElement>('.flap')!, dv = this.el.querySelector<HTMLElement>('.dive')!;
    f.textContent = main; f.setAttribute('aria-label', `${main} (hold)`);
    dv.textContent = second; dv.setAttribute('aria-label', second);
  }

  /** Show a hold button as latched on (the mole's Sense toggle). */
  setPressed(btn: 'flap' | 'dive', on: boolean) {
    this.el.querySelector(`.${btn}`)!.classList.toggle('on', on);
  }

  setVisible(v: boolean) { this.el.hidden = !v; this.enabled = v; this.clearQueued(); this.flapTouch = false; this.diveTouch = false; }
  clearQueued() { this.actionQueued = false; this.pauseQueued = false; }
  /** Pause key pressed while menus are open (consumes it). */
  takePause() { const p = this.pauseQueued; this.pauseQueued = false; return p; }

  update() {
    const k = this.keys, s = this.state;
    let x = 0, y = 0;
    if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
    if (k.has('KeyW') || k.has('ArrowUp')) y -= 1;   // y is screen-down; W / stick-up climbs
    if (k.has('KeyS') || k.has('ArrowDown')) y += 1;
    let flap = k.has('Space') || this.flapTouch;
    let dive = k.has('ShiftLeft') || k.has('ShiftRight') || this.diveTouch;
    let action = this.actionQueued, pause = this.pauseQueued;
    if (this.stickId !== null) { x += this.stickVec.x; y += this.stickVec.y; }
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p) continue;
      const dz = (v: number) => (Math.abs(v) < 0.15 ? 0 : v);
      x += dz(p.axes[0] ?? 0); y += dz(p.axes[1] ?? 0);
      flap ||= !!p.buttons[0]?.pressed;
      dive ||= !!p.buttons[7]?.pressed;
      if (p.buttons[2]?.pressed && !(p as any)._x) action = true;
      (p as any)._x = p.buttons[2]?.pressed;
      if (p.buttons[9]?.pressed && !(p as any)._s) pause = true;
      (p as any)._s = p.buttons[9]?.pressed;
    }
    s.steerX = Math.max(-1, Math.min(1, x));
    // Casual-friendly: stick up / W climbs, stick down / S noses down.
    s.steerY = Math.max(-1, Math.min(1, -y));
    s.flap = flap; s.dive = dive; s.action = action; s.pause = pause;
    this.actionQueued = false; this.pauseQueued = false;
  }
}
