// Same five spots, any build: node tools/spots.mjs <port> <prefix> [mobile] [q]
import { createRequire } from 'module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const [port, prefix, dev, q] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext(dev === 'mobile' ? { ...devices['iPhone 13 landscape'] } : { viewport: { width: 1280, height: 720 } });
const p = await ctx.newPage();
const errs = [];
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
await p.goto(`http://localhost:${port}/index.html?auto=1${q ? '&q=' + q : ''}`);
await p.waitForFunction(() => window.__game);
const shot = (n) => p.screenshot({ path: `shots/${prefix}-${n}.png` });
const K = p.keyboard;
const st = () => p.evaluate(() => { const h = window.__game.ph; return { gr: h.grounded, at: h.air.time, s: h.loc.s }; });
await p.waitForTimeout(1500);
await p.evaluate(() => { document.getElementById('overlay').style.display = 'none'; });
await p.waitForTimeout(300); await shot('1-start-gate');
await K.press('Enter'); await p.waitForFunction(() => window.__game.state === 'race', null, { timeout: 120000 });
const gwait = async (sec) => { const t0 = await p.evaluate(() => window.__game.raceTime); await p.waitForFunction((t) => window.__game.raceTime >= t, t0 + sec, { timeout: 120000, polling: 16 }); };
// carve
await p.evaluate(() => { const g = window.__game; g.ph.place(455, -3, 27); g.cam.snap(g.ph); });
await gwait(0.5);
await K.down('ArrowRight'); await gwait(0.6); await shot('2-carve'); await K.up('ArrowRight');
// big kicker: mid-air trick then landing
await p.evaluate(() => { const g = window.__game; g.ph.place(770, -10, 30); g.cam.snap(g.ph); });
for (let i = 0; i < 600; i++) { await p.waitForTimeout(16); if (!(await st()).gr) break; }
await K.down('ArrowLeft'); await K.down('KeyL'); await gwait(0.6); await shot('3-midair-trick');
await K.up('KeyL'); await gwait(0.18); await K.up('ArrowLeft');
for (let i = 0; i < 600; i++) { await p.waitForTimeout(16); if ((await st()).gr) break; }
await gwait(0.12); await shot('4-landing-spray');
// finish area
await p.evaluate(() => { const g = window.__game; g.ph.place(g.track.finishS - 95, 0, 30); g.cam.snap(g.ph); });
await gwait(1.2); await shot('5-finish');
console.log(prefix, 'fps', (await p.evaluate(() => window.__game.fps)).toFixed(1), 'errors:', errs.length ? errs.slice(0, 6) : 0);
await b.close();
