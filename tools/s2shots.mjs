// Stage 2 screens: rider select, race start with rivals, signature trick, results.
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await p.goto('http://localhost:8123/index.html?auto=1&q=2');
await p.waitForFunction(() => window.__game);
await p.waitForTimeout(2500);
await p.screenshot({ path: 'shots/s2-select.png' });
await p.click('.rcard:nth-child(3)'); await p.waitForTimeout(2500);
await p.screenshot({ path: 'shots/s2-select-zee.png' });
await p.click('#startBtn');
await p.waitForFunction(() => window.__game.state === 'race', null, { timeout: 120000 });
const gwait = async (sec) => { const t0 = await p.evaluate(() => window.__game.raceTime); await p.waitForFunction((t) => window.__game.raceTime >= t, t0 + sec, { timeout: 180000, polling: 16 }); };
await gwait(1.6); await p.screenshot({ path: 'shots/s2-race-start.png' });
// signature trick off the big park kicker with a full meter
await p.evaluate(() => { const g = window.__game; g.ph.place(770, -10, 31); g.ph.boost = 1; g.cam.snap(g.ph); });
await p.keyboard.down('Space');
for (let i = 0; i < 900; i++) { await p.waitForTimeout(16); if (!(await p.evaluate(() => window.__game.ph.grounded))) break; }
await p.keyboard.up('Space'); await p.keyboard.down('KeyE'); await gwait(0.75); await p.screenshot({ path: 'shots/s2-ultra.png' }); await p.keyboard.up('KeyE');
for (let i = 0; i < 1200; i++) { await p.waitForTimeout(16); if (await p.evaluate(() => window.__game.ph.grounded)) break; }
await gwait(0.25); await p.screenshot({ path: 'shots/s2-ultra-land.png' });
console.log('ultra result', await p.evaluate(() => { const h = window.__game.ph; return { score: h.score, boost: h.boost, crashT: h.crashT, combo: h.combo }; }));
await p.evaluate(() => { const g = window.__game; g.ph.place(g.track.finishS - 40, 0, 30); });
await p.waitForFunction(() => window.__game.state === 'finished', null, { timeout: 120000 });
await p.waitForTimeout(4500); await p.screenshot({ path: 'shots/s2-results.png' });
console.log('errors', errs.length ? errs.slice(0, 5) : 0);
await b.close();
