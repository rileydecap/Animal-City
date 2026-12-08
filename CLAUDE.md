# Animal City — agent notes

- Plan to follow: `docs/DESIGN.md` (copy of the design doc; the live Claude Doc is linked at the top).
- Original 2D prototype (Pelican Air): `legacy/index.html`. Reuse its flight feel and humour, not its code.
- Owner: Riley. Wants near-photoreal graphics, multi-day polish, short bullet updates.

## Overrides to the design doc (from Riley, Dec 8 2026)
- **Primary test device is an iPhone, portrait.** Every screen must work at 390x844 and 360x640, with touch controls. Desktop keyboard/mouse/controller still supported.
- Free CC0 assets (Poly Haven, ambientCG, etc.) are approved. Record each one in `public/assets/CREDITS.md`.
- Do not publish anything publicly or spend money without asking Riley.
- Work phase by phase (Phase 0 graphics, Phase 1 pelican slice, ...). Each step gets a reviewer pass against the quality bar; redo anything that looks simple.

## Stack
- Three.js (WebGPURenderer + TSL, WebGL2 fallback), TypeScript, Vite, Rapier.
- `npm run dev` to serve, `npm run build` to build, `npm run check` for types.
