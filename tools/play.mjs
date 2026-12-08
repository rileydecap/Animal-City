// Scripted play test for Animal City. Run from the repo root with `npx vite preview --port 4173` serving dist/.
// usage: node play.mjs outprefix w h "query" "setupJS" steps.json
// steps: [[ms, "js"], ...]; a js of "shot" takes a screenshot.
import { chromium } from 'playwright-core';
import fs from 'fs';
const [out, w, h, q, setup, stepsFile] = process.argv.slice(2);
const steps = JSON.parse(fs.readFileSync(stepsFile, 'utf8'));
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const logs = [];
p.on('console', m => { if (['error','warning'].includes(m.type()) && !/404|GL Driver/.test(m.text())) logs.push(m.type() + ': ' + m.text()); });
p.on('pageerror', e => logs.push('pageerror: ' + e.message));
await p.goto('http://localhost:4173/?' + q);
await p.waitForFunction(() => window.__ac?.ready, null, { timeout: 90000 });
await p.waitForTimeout(1500);
if (setup) await p.evaluate(setup);
let n = 0;
for (const [ms, js] of steps) {
  await p.waitForTimeout(ms);
  if (js === 'shot') { await p.screenshot({ path: `${out}${n++}.png` }); continue; }
  const r = await p.evaluate(js);
  if (r !== undefined) console.log(JSON.stringify(r));
}
console.log(logs.slice(0, 10).map(l => l.slice(0, 800)).join('\n'));
await b.close();
