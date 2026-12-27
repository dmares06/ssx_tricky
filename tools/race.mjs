// Headless race: 5 AI rivals vs a stand-in "player" (centre-line autopilot; pass --good to make it boost).
import { buildTrack, COURSE_1 } from '../src/track.js';
import { RiderPhysics, TUNING } from '../src/physics.js';
import { AIRider, RIVALS } from '../src/ai.js';
import { RIDERS } from '../src/riders.js';
const good = process.argv.includes('--good');
const track = buildTrack(COURSE_1);
const player = new RiderPhysics(track); player.setStats(RIDERS[0].stats);
const lanes = [-10, -6, -2, 6, 10];
const ais = RIVALS.map((d, i) => { const a = new AIRider(track, d, RIDERS[d.rider].stats, lanes[i]); a.reset(track.startS, lanes[i]); a.ph.speed = TUNING.startSpeed; return a; });
player.place(track.startS, 2, TUNING.startSpeed);
const inp = { steer: 0, flip: 0, jumpHeld: false, crouch: false, boost: false, grab: 0, ultra: false };
let t = 0; const dt = 1 / 120;
while (t < 300 && (!player.finished || ais.some((a) => !a.ph.finished))) {
  if (t % (1 / 60) < dt) for (const a of ais) a.think(1 / 60, player);
  const rel = player.yaw - track.yawAt(player.loc);
  inp.steer = player.grounded ? Math.max(-1, Math.min(1, rel * 2.5 - (player.loc.d - 2) * 0.06)) : 0;
  inp.boost = good && player.boost > 0.2;
  if (good && player.grounded) player.boost = Math.min(1, player.boost + dt * 0.08); // stand-in for trick income
  if (!player.finished) { player.step(dt, inp); if (player.finished) player.finishTime = t; }
  for (const a of ais) if (!a.ph.finished) { a.ph.step(dt, a.inp); if (a.ph.finished) a.ph.finishTime = t; }
  t += dt;
}
const rows = [['PLAYER', player], ...ais.map((a) => [a.name, a.ph])].sort((x, y) => (x[1].finishTime || 999) - (y[1].finishTime || 999));
for (const [n, p] of rows) console.log(n.padEnd(8), (p.finishTime || 0).toFixed(1).padStart(6), 's  crashes', p.crashes, ' score', p.score, ' top', (p.topSpeed * 3.6).toFixed(0), ' bestCombo', p.bestCombo);
