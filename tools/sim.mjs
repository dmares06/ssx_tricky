// Headless physics sim (no browser): autopilot steering + scripted boost.
// Used to hunt physics glitches and to check run times quickly.
import { buildTrack, COURSE_1 } from '../src/track.js';
import { RiderPhysics, TUNING } from '../src/physics.js';
const boostAlways = process.argv.includes('--boost');
const verbose = process.argv.includes('-v');
const track = buildTrack(COURSE_1);
let t = 0; const ev = [];
const ph = new RiderPhysics(track, (type, d) => {
  if (type === 'land') ev.push({ t, s: ph.loc.s, d: ph.loc.d, air: ph.air.time, v: ph.speed });
  if (type === 'respawn' || type === 'bump') ev.push({ t, type, s: ph.loc.s });
});
ph.speed = TUNING.startSpeed;
const inp = { steer: 0, flip: 0, jumpHeld: false, crouch: false, boost: false, grab: 0 };
const dt = 1 / 120;
let preLaunch = null;
while (!ph.finished && t < 400) {
  const rel = ph.yaw - track.yawAt(ph.loc);
  inp.steer = ph.grounded ? Math.max(-1, Math.min(1, rel * 2.5 - ph.loc.d * 0.06)) : 0;
  if (boostAlways) { inp.boost = true; ph.boost = 1; }
  const wasG = ph.grounded, s0 = ph.loc.s, d0 = ph.loc.d, v0 = ph.speed, dF0 = ph.dF;
  ph.step(dt, inp); t += dt;
  if (wasG && !ph.grounded) preLaunch = { s: s0, d: d0, v: v0, dF: dF0, hw: track.hwAt(ph.loc) };
  if (!wasG && ph.grounded && ph.air.time < 0.3 && verbose) console.log('micro-air', JSON.stringify(preLaunch), 'air', ph.air.time.toFixed(3));
}
const micro = ev.filter((e) => e.air !== undefined && e.air < 0.3).length;
console.log(`finished=${ph.finished} time=${t.toFixed(1)}s top=${(ph.topSpeed * 3.6).toFixed(0)}kmh airs=${ph.airCount} microAirs=${micro} others=${JSON.stringify(ev.filter((e) => e.type))}`);
if (verbose) for (const e of ev) if (e.air) console.log(`  land s=${e.s.toFixed(0)} d=${e.d.toFixed(1)} air=${e.air.toFixed(2)} v=${(e.v * 3.6).toFixed(0)}`);
