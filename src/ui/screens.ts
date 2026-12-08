// Menus: title, choose your journey, name and look, pause, upgrades, journal,
// settings and the market stall. Thin glass panels over the live 3D scene.

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export class Screen {
  readonly root: HTMLElement;
  constructor(cls: string, html: string) {
    this.root = el('div', `screen ${cls}`, html);
    this.root.hidden = true;
    document.body.appendChild(this.root);
  }
  q<T extends HTMLElement = HTMLElement>(s: string) { return this.root.querySelector(s) as T; }
  show() { this.root.hidden = false; requestAnimationFrame(() => this.root.classList.add('in')); }
  hide() { this.root.classList.remove('in'); this.root.hidden = true; }
  get open() { return !this.root.hidden; }
}

const FUNNY = ['Captain Gulp', 'Beaky McBeakface', 'Sir Scoops', 'Big Mouth Barry', 'Pouchy', 'Admiral Anchovy', 'Gus', 'Marge', 'Wingston', 'Pelly', 'Flapjack', 'Lady Gullet', 'Professor Pouch', 'Skipper'];
export const randomName = () => FUNNY[Math.floor(Math.random() * FUNNY.length)];

export interface TitleHooks { canContinue: boolean; continueLabel: string; onContinue(): void; onNew(): void; onSettings(): void; /** more than one journey saved: show Load */ canLoad?: boolean; onLoad?(): void }

export function titleScreen(h: TitleHooks) {
  const s = new Screen('title', `
    <div class="title-wrap">
      <h1>Animal City</h1>
      <p class="tag">The humans think they run this city.</p>
      <div class="menu">
        ${h.canContinue ? `<button type="button" class="primary" data-a="continue">Continue<small>${esc(h.continueLabel)}</small></button>` : ''}
        ${h.canLoad ? '<button type="button" data-a="load">Load a journey</button>' : ''}
        <button type="button" class="${h.canContinue ? '' : 'primary'}" data-a="new">New Journey</button>
        <button type="button" data-a="settings">Settings</button>
      </div>
      <p class="fine">Best in portrait. Sound on.</p>
    </div>`);
  s.root.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest('button')?.dataset.a;
    if (a === 'continue') h.onContinue(); else if (a === 'load') h.onLoad?.(); else if (a === 'new') h.onNew(); else if (a === 'settings') h.onSettings();
  });
  return s;
}

export function chooseScreen(onPick: (animal: 'pelican' | 'mole') => void, onBack: () => void) {
  const s = new Screen('choose', `
    <div class="panel">
      <h2>Choose your journey</h2>
      <div class="cards">
        <button type="button" class="card pick" data-a="pelican">
          <b>Pelican</b><span>A harbour pelican starting an air-taxi.</span>
          <em>Earn by flying animals around the city.</em><i>Easy · recommended first</i>
        </button>
        <button type="button" class="card pick" data-a="mole">
          <b>Mole</b><span>A mole tunnelling under Old Town.</span>
          <em>Dig for worms and lost treasure, sell it up the cellar hatch.</em><i>New · chapter 1 playable</i>
        </button>
        <div class="card locked" aria-disabled="true"><b>Dog</b><span>A family dog with a secret jewellery habit.</span><i>Coming later</i></div>
      </div>
      <button type="button" class="link" data-a="back">Back</button>
    </div>`);
  s.root.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest('button')?.dataset.a;
    if (a === 'pelican' || a === 'mole') onPick(a); else if (a === 'back') onBack();
  });
  return s;
}

export interface LookChoice { name: string; variant: number; accessory: 'none' | 'band' | 'bandana' }
export function nameScreen(onDone: (c: LookChoice) => void, onBack: () => void, onPreview: (c: LookChoice) => void) {
  const s = new Screen('name', `
    <div class="panel bottom">
      <h2>Name your pelican</h2>
      <div class="namerow">
        <input type="text" maxlength="20" autocomplete="off" autocapitalize="words" spellcheck="false" aria-label="Pelican name" />
        <button type="button" class="dice" data-a="dice" aria-label="Random name">🎲</button>
      </div>
      <div class="row2"><span>Plumage</span><div class="seg" data-k="variant">
        <button type="button" data-v="0" aria-pressed="true">Brown</button><button type="button" data-v="1">Pale</button><button type="button" data-v="2">Dark</button><button type="button" data-v="3">Young</button>
      </div></div>
      <div class="row2"><span>Extra</span><div class="seg" data-k="accessory">
        <button type="button" data-v="none" aria-pressed="true">None</button><button type="button" data-v="band">Leg band</button><button type="button" data-v="bandana">Bandana</button>
      </div></div>
      <div class="actions"><button type="button" class="link" data-a="back">Back</button><button type="button" class="primary" data-a="go">Start flying</button></div>
    </div>`);
  const input = s.q<HTMLInputElement>('input');
  input.value = randomName();
  const choice = (): LookChoice => ({
    name: input.value.trim() || 'Pelican',
    variant: Number(s.q('[data-k="variant"] [aria-pressed="true"]').dataset.v),
    accessory: s.q('[data-k="accessory"] [aria-pressed="true"]').dataset.v as LookChoice['accessory'],
  });
  s.root.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    if (b.dataset.a === 'dice') input.value = randomName();
    else if (b.dataset.a === 'go') onDone(choice());
    else if (b.dataset.a === 'back') onBack();
    else if (b.dataset.v !== undefined) {
      b.parentElement!.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      onPreview(choice());
    }
  });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') onDone(choice()); });
  return s;
}

export interface PauseHooks { onResume(): void; onUpgrades(): void; onJournal(): void; onSettings(): void; onQuit(): void }
export function pauseScreen(h: PauseHooks) {
  const s = new Screen('pause', `
    <div class="panel">
      <h2>Paused</h2>
      <div class="menu">
        <button type="button" class="primary" data-a="resume">Resume</button>
        <button type="button" data-a="upgrades">Upgrades</button>
        <button type="button" data-a="journal">Journal</button>
        <button type="button" data-a="settings">Settings</button>
        <button type="button" class="link" data-a="quit">Save and quit to title</button>
      </div>
    </div>`);
  s.root.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest('button')?.dataset.a;
    if (a === 'resume') h.onResume(); else if (a === 'upgrades') h.onUpgrades(); else if (a === 'journal') h.onJournal(); else if (a === 'settings') h.onSettings(); else if (a === 'quit') h.onQuit();
  });
  return s;
}

/** Generic list panel with a back button; `render` fills the body. */
export function listScreen(cls: string, title: string, onBack: () => void) {
  const s = new Screen(cls, `<div class="panel tall"><h2>${title}</h2><div class="body"></div><button type="button" class="primary" data-a="back">Done</button></div>`);
  s.q('[data-a="back"]').addEventListener('click', onBack);
  return s;
}
