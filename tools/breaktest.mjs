// Abuse test: no autopilot. Tries to ride backwards, leave the course, spam
// inputs, resize mid-race, restart mid-crash. Asserts the rider never sticks.
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
await p.goto('http://localhost:8123/index.html?q=0');
await p.waitForFunction(() => window.__game);
const snap = () => p.evaluate(() => { const g = window.__game, h = g.ph; return { st: g.state, s: h.loc.s, d: h.loc.d, v: h.speed, y: h.pos.y,
  rel: h.yaw - g.track.yawAt(h.loc), lim: g.track.hwAt(h.loc) + g.track.edgeLimit, crash: h.crashT, gr: h.grounded,
  ok: [h.pos.x, h.pos.y, h.pos.z, h.speed, h.yaw].every(Number.isFinite), cw: g.renderer.domElement.width }; });
const K = p.keyboard; const res = [];
const check = async (name, fn) => { const r = await fn(); res.push(`${r ? 'PASS' : 'FAIL'}  ${name}`); };
await K.press('Enter'); await p.waitForTimeout(3200);

await check('hold LEFT 7s: still progressing, heading clamped, inside bounds', async () => {
  const a = await snap(); await K.down('ArrowLeft'); await p.waitForTimeout(7000); await K.up('ArrowLeft'); const z = await snap();
  console.log(`   s ${a.s.toFixed(0)} -> ${z.s.toFixed(0)}, d=${z.d.toFixed(1)} (limit ${z.lim.toFixed(1)}), rel=${z.rel.toFixed(2)}`);
  return z.ok && z.s - a.s > 60 && Math.abs(z.d) <= z.lim + 0.5 && Math.abs(z.rel) < 1.4; });
await check('hold RIGHT + boost 7s into the opposite wall', async () => {
  const a = await snap(); await K.down('ArrowRight'); await K.down('ShiftLeft'); await p.waitForTimeout(7000); await K.up('ArrowRight'); await K.up('ShiftLeft'); const z = await snap();
  console.log(`   s ${a.s.toFixed(0)} -> ${z.s.toFixed(0)}, d=${z.d.toFixed(1)}`);
  await p.screenshot({ path: 'shots/break-wall.png' });
  return z.ok && z.s - a.s > 60 && Math.abs(z.d) <= z.lim + 0.5; });
await check('spam jump + all grabs + flips for 8s', async () => {
  const a = await snap(); const keys = ['Space', 'KeyJ', 'KeyK', 'KeyL', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
  for (let i = 0; i < 160; i++) { const k = keys[(i * 7) % keys.length]; await K.down(k); await p.waitForTimeout(25); await K.up(k); await p.waitForTimeout(25); }
  const z = await snap(); console.log(`   s ${a.s.toFixed(0)} -> ${z.s.toFixed(0)}`); return z.ok && z.s - a.s > 50; });
await check('resize mid-race (portrait then back)', async () => {
  await p.setViewportSize({ width: 420, height: 800 }); await p.waitForTimeout(600); const m = await snap();
  await p.screenshot({ path: 'shots/break-portrait.png' });
  await p.setViewportSize({ width: 1280, height: 720 }); await p.waitForTimeout(600); const z = await snap();
  console.log(`   canvas width ${m.cw} -> ${z.cw}`); return m.cw === 420 && z.cw === 1280 && z.ok; });
await check('R respawns to centre line', async () => { await K.press('KeyR'); await p.waitForTimeout(100); const z = await snap(); return Math.abs(z.d) < 2 && z.gr; });
await check('land a spin sideways -> crash -> auto-recover', async () => {
  for (let i = 0; i < 400; i++) { await K.down('Space'); await p.waitForTimeout(350); await K.up('Space'); await K.down('ArrowLeft'); await p.waitForTimeout(190); await K.up('ArrowLeft');
    await p.waitForTimeout(900); if ((await snap()).crash > 0) break; }
  const c = await snap(); await p.screenshot({ path: 'shots/break-crash.png' });
  await p.waitForTimeout(3000); const z = await snap();
  console.log(`   crashT ${c.crash.toFixed(2)} -> ${z.crash.toFixed(2)}, v=${(z.v * 3.6).toFixed(0)}kmh`); return c.crash > 0 && z.crash <= 0 && z.v > 5; });
await check('restart (Enter) during a crash resets cleanly', async () => {
  await p.evaluate(() => { window.__game.ph.crashT = 2; }); await K.press('Enter'); await p.waitForTimeout(200); const z = await snap();
  return z.st === 'countdown' && z.crash <= 0 && z.s < 20; });
console.log(res.join('\n')); console.log('console errors:', errs.length ? errs : 0);
await b.close();
