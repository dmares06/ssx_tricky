// Scripted playtest. Steering uses the game's ?auto=1 centre-line autopilot;
// jumps, spins, flips, grabs and boost are real key events.
//   node tools/playtest.mjs [desktop|mobile]
import { createRequire } from 'module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const mode = process.argv[2] || 'desktop';
const URL = 'http://localhost:8123/index.html?auto=1&q=0';
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext(mode === 'mobile'
  ? { ...devices['iPhone 13 landscape'] }
  : { viewport: { width: 1280, height: 720 } });
const p = await ctx.newPage();
const errs = [];
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
const shot = (n) => p.screenshot({ path: `shots/${mode}-${n}.png` });
const t0 = Date.now();
await p.goto(URL);
await p.waitForFunction(() => window.__game);
console.log('load ms:', Date.now() - t0);
await p.waitForTimeout(600);
await shot('01-title');
if (mode === 'mobile') await p.tap('#startBtn'); else await p.keyboard.press('Enter');
await p.waitForTimeout(900);
await shot('02-countdown');

// Per-jump plans: spin/flip targets in degrees, grab key, or a deliberate crash.
const PLANS = [
  { spin: 360, grab: 'KeyJ', shots: true },
  { flip: -360, grab: 'KeyL', shots: true },
  { boost: true },
  { spin: 270, crash: true, shots: true },   // lands 90 deg off -> must crash
  { spin: -360, grab: 'KeyK' },
  { spin: 540, grab: 'KeyL' },
  { flip: 360, spin: 180, grab: 'KeyJ' },
  { spin: 720, grab: 'KeyJ' },
];
const snap = () => p.evaluate(() => { const g = window.__game, h = g.ph; return {
  st: g.state, s: h.loc.s, d: h.loc.d, v: h.speed, gr: h.grounded, lip: g.track.nextLipDist(h.loc.s, h.loc.d),
  spin: h.air.spin, flip: h.air.flip, at: h.air.time, crash: h.crashT, fps: g.fps, t: g.raceTime,
  score: h.score, boost: h.boost, name: h.air.name }; });
const K = p.keyboard;
const held = new Set(), flags = new Set();
const down = async (k) => { if (!held.has(k)) { held.add(k); await K.down(k); } };
const up = async (k) => { if (held.has(k)) { held.delete(k); await K.up(k); } };
const tapBtn = async (sel, type) => p.dispatchEvent(sel, type, { pointerId: 7, pointerType: 'touch', isPrimary: true });

let jump = -1, plan = null, wasGr = true, charging = false, fpsS = [], log = [], shotMid = false, boostT = 0, lastLand = 0;
const setJump = async (on) => {
  if (mode === 'mobile') await tapBtn('#bJump', on ? 'pointerdown' : 'pointerup');
  else on ? await down('Space') : await up('Space');
};
for (let i = 0; i < 9000; i++) {
  await p.waitForTimeout(16);
  const s = await snap();
  if (s.st === 'race') fpsS.push(s.fps);
  if (s.st === 'finished') break;
  if (s.st !== 'race') continue;

  if (s.gr && s.crash <= 0) {
    if (!wasGr) { // just landed
      for (const k of [...held]) if (k !== 'Space') await up(k);
      log.push(`land  s=${s.s.toFixed(0)} d=${s.d.toFixed(1)} air=${s.at.toFixed(2)}s score=${s.score} boost=${s.boost.toFixed(2)}`);
      lastLand = Date.now();
      if (plan && plan.shots) setTimeout(() => shot(`0${5 + jump * 2}-land-jump${jump + 1}`), 250);
    }
    if (!charging && s.lip < 26 && s.lip > 6) { charging = true; await setJump(true); }
    else if (charging && (s.lip <= Math.max(3, s.v * 0.13) || s.lip === Infinity || s.lip === null)) {
      charging = false; await setJump(false);
    }
    // boost on plan 3's run-in and whenever the meter is over half on a straight
    if (s.boost > 0.5 && Date.now() - lastLand > 400 && !boostT) { boostT = Date.now(); await down('ShiftLeft'); }
  }
  if (boostT && Date.now() - boostT > 900 && !flags.has('shotBoost')) { flags.add('shotBoost'); await shot('10-boost'); }
  if (boostT && (Date.now() - boostT > 2500 || s.boost < 0.05)) { boostT = 0; await up('ShiftLeft'); }

  if (!s.gr && wasGr && s.crash <= 0) { // takeoff
    charging = false; await setJump(false);
    jump++; plan = PLANS[jump % PLANS.length]; shotMid = false;
    log.push(`jump${jump + 1} s=${s.s.toFixed(0)} v=${(s.v * 3.6).toFixed(0)}kmh plan=${JSON.stringify(plan)}`);
    if (plan.spin) await down(plan.spin > 0 ? 'ArrowLeft' : 'ArrowRight');
    if (plan.flip) await down(plan.flip > 0 ? 'ArrowUp' : 'ArrowDown');
    if (plan.grab) await down(plan.grab);
    if (jump === 0) setTimeout(() => shot('03-first-jump-perfect'), 120);
  }
  if (!s.gr && plan) {
    if (plan.spin && Math.abs(s.spin) >= Math.abs(plan.spin) - 22) { await up('ArrowLeft'); await up('ArrowRight'); }
    if (plan.flip && Math.abs(s.flip) >= Math.abs(plan.flip) - 22) { await up('ArrowUp'); await up('ArrowDown'); }
    if (plan.shots && !shotMid && s.at > 0.5) { shotMid = true; await shot(`0${4 + jump * 2}-midair-jump${jump + 1}`); }
    if (plan.grab && s.at > 0.85) await up(plan.grab);
  }
  if (s.crash > 0 && !flags.has('shotCrash')) { flags.add('shotCrash'); log.push(`CRASH s=${s.s.toFixed(0)}`); setTimeout(() => shot('11-crash'), 500); }
  wasGr = s.gr;
}
await p.waitForTimeout(2600);
await shot('12-results');
const fin = await p.evaluate(() => { const g = window.__game, h = g.ph; return { time: g.raceTime, score: h.score, best: h.bestTrickName + ' ' + h.bestTrick, top: h.topSpeed * 3.6, crashes: h.crashes, airs: h.airCount }; });
fpsS.sort((a, c) => a - c);
console.log(log.join('\n'));
console.log('RESULT', JSON.stringify(fin));
console.log(`FPS avg=${(fpsS.reduce((a, c) => a + c, 0) / fpsS.length).toFixed(1)} min=${fpsS[0].toFixed(1)} p5=${fpsS[Math.floor(fpsS.length * 0.05)].toFixed(1)}`);
console.log('console errors:', errs.length ? errs : 0);
await b.close();
