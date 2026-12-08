// Phase 0 showcase controls: time of day, weather and graphics quality.
// Thin glass panels that fade after a few seconds of no input.
import type { Weather } from '../core/environment';
import type { QualitySetting } from '../core/quality';

interface Hooks {
  getHour(): number; setHour(h: number): void;
  getWeather(): Weather; setWeather(w: Weather): void;
  getQuality(): QualitySetting; setQuality(q: QualitySetting): void;
  backend: string;
}

const TIMES: Array<[string, number]> = [['Sunrise', 6.55], ['Noon', 12.5], ['Sunset', 19.45], ['Night', 22.5]];
const WEATHERS: Array<[string, Weather]> = [['Clear', 'clear'], ['Fog', 'fog'], ['Rain', 'rain']];
const QUALITIES: Array<[string, QualitySetting]> = [['Auto', 'auto'], ['Low', 'low'], ['Med', 'medium'], ['High', 'high'], ['Ultra', 'ultra']];

export function buildShowcaseUI(h: Hooks) {
  const root = document.getElementById('ui')!;
  const debug = new URLSearchParams(location.search).has('debug');
  root.innerHTML = `
    <div class="topline glass fade-idle"><b>The old pier</b> · drag to look around</div>
    ${debug ? '<div class="fps glass" aria-hidden="true"></div>' : ''}
    <button type="button" class="pill glass fade-idle" aria-expanded="false" aria-controls="scene-dock">Scene</button>
    <div id="scene-dock" class="dock glass" role="group" aria-label="Scene controls" hidden>
      <div class="row"><span>Time</span><div class="seg" data-k="time"></div></div>
      <div class="row"><span>Weather</span><div class="seg" data-k="weather"></div></div>
      <div class="row"><span>Quality</span><div class="seg" data-k="quality"></div></div>
    </div>`;
  const pill = root.querySelector('.pill') as HTMLButtonElement;
  const dock = root.querySelector('.dock') as HTMLElement;
  const setOpen = (open: boolean) => {
    dock.hidden = !open;
    pill.setAttribute('aria-expanded', String(open));
    pill.textContent = open ? 'Done' : 'Scene';
    document.body.classList.toggle('dock-open', open);
  };
  pill.onclick = () => setOpen(pill.getAttribute('aria-expanded') !== 'true');
  addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });
  const seg = (k: string) => root.querySelector(`[data-k="${k}"]`) as HTMLElement;
  const fill = (el: HTMLElement, items: Array<[string, any]>, isOn: (v: any) => boolean, set: (v: any) => void) => {
    el.innerHTML = items.map(([label, v], i) => `<button type="button" data-i="${i}" aria-pressed="${isOn(v)}">${label}</button>`).join('');
    el.onclick = (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b) return;
      set(items[Number(b.dataset.i)][1]);
      el.querySelectorAll('button').forEach((x, i) => x.setAttribute('aria-pressed', String(isOn(items[i][1]))));
    };
  };
  const nearTime = (v: number) => Math.abs(h.getHour() - v) < 0.6;
  fill(seg('time'), TIMES, nearTime, h.setHour);
  fill(seg('weather'), WEATHERS, (v) => h.getWeather() === v, h.setWeather);
  fill(seg('quality'), QUALITIES, (v) => h.getQuality() === v, h.setQuality);

  // Fade the UI when idle so the picture carries the scene.
  let idle: number | undefined;
  const wakeUI = () => {
    document.body.classList.remove('ui-idle');
    clearTimeout(idle);
    idle = window.setTimeout(() => { if (dock.hidden) document.body.classList.add('ui-idle'); }, 4000);
  };
  addEventListener('pointerdown', wakeUI);
  addEventListener('keydown', wakeUI);
  wakeUI();

  const fpsEl = root.querySelector('.fps') as HTMLElement | null;
  return {
    setFps(fps: number, preset: string) { if (fpsEl) fpsEl.textContent = `${Math.round(fps)} fps · ${preset} · ${h.backend}`; },
  };
}
