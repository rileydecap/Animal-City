---
name: save-system
description: Robust browser game saves - versioned JSON in IndexedDB with localStorage fallback and timeouts, slots and per-character journeys, rolling autosaves, defaults-merge migrations so old saves never break, export/import, and what not to save.
---
# Save system (browser)

## Shape
```ts
interface SaveRoot { version: number; slots: Slot[]; last: { slot: number; character: string } | null }
interface Slot { id: number; created: number; flags: Record<string, boolean>; journeys: Record<string, Journey | undefined> }
```
- A **journey** is everything about one playable character's run: name, look, money, upgrades, chapter, `story: Record<string, number>` (small flags/step counters), `items`, `playtime`, `hour`.
- World-shared facts (a market upgraded by any character) live in `slot.flags`.
- Save *game state*, never render objects. Rebuild world changes (opened doors, carved tunnels) from state on load.

## Storage
- IndexedDB, one store, key `root` + `auto.<slot>.<char>.<n>` rolling copies (keep 3).
- `openDB()` resolves `null` on error/blocked or after a **4 s timeout** — never hang the game on storage (iOS private mode, quota).
- Fallback to `localStorage` (try/catch everything).
- Write is async and fire-and-forget from gameplay; serialise writes (a promise chain) so two saves can't interleave.

## Migrations (old saves must always load)
```ts
function migrate(root: any): SaveRoot {
  if (!root || !Array.isArray(root.slots)) return empty();
  for (const s of root.slots) for (const [k, j] of Object.entries(s.journeys ?? {})) {
    const d = NEW[k](j.name ?? 'Nameless');                        // a fresh journey = all current defaults
    s.journeys[k] = { ...d, ...j, upgrades: { ...d.upgrades, ...j.upgrades }, story: { ...j.story }, items: { ...j.items } };
  }
  root.version = CURRENT; return root;
}
```
- Defaults-merge (nested one level for objects) handles every *added* field for free.
- Renamed/restructured fields: a named, idempotent converter (`toTracks(j)`) gated on a detectable old shape; refund currency when something the player paid for no longer exists.
- When you add a progress number derived from history, credit old saves (`st.rep ??= coinsEarned + steals`).
- Unit-check: keep a few old save JSONs in `tests/saves/` and load them in a play test after every save-shape change.

## When to autosave
On every economic event (sale, delivery, purchase), chapter step, mode change, and every 60 s of play; on `visibilitychange` → hidden (phones kill tabs). Snapshot the live controller into the journey first (`controller.snapshot()`).

## Title flow
Continue = `root.last` (straight into play). New = pick character → name → slot (last played without this character, else free slot, else ask to overwrite the oldest). Max slots small (3).

## Size
Measure `JSON.stringify(root).length` in tests. Large data (voxels, explored maps) → run-length encode, cache per chunk, save only modified chunks. Target < 1 MB per slot.

## Export/import
`exportJSON()` (pretty) and `importJSON(text)` through `migrate()` — bug reports and moving between devices.

## Never
Never save wall-clock-based payouts that could be exploited by changing the clock; never save derived values you can recompute; never trust a field exists without the merge.
