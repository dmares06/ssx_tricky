// AI rivals. They ride the SAME physics as the player through the same input
// shape: steer, charge jumps at lips, spin and grab in the air, boost, and
// sometimes get it wrong. Mild invisible rubber-banding via a drag multiplier.
import { RiderPhysics, TUNING } from './physics.js';

// Personalities (0..1 knobs).
//  line: how tightly they hold the fast line · tricks: how much they go for
//  air score · risk: chance of over-rotating · boost: how eagerly they burn
//  meter · band: rubber-band strength · block: tendency to cut across you
export const RIVALS = [
  { name: 'RAZOR', tag: 'Blocker', rider: 3, pers: { line: 0.8, tricks: 0.3, risk: 0.10, boost: 0.9, band: 0.10, block: 1 },
    look: { jacket: '#b3121f', yoke: '#111318', stripe: '#f2f2f2', pants: '#111318', pantStripe: '#b3121f', glove: '#b3121f', helmet: '#111318', board: ['#b3121f', '#111318'] } },
  { name: 'NOVA', tag: 'Show-off', rider: 2, pers: { line: 0.5, tricks: 1.0, risk: 0.16, boost: 0.6, band: 0.10, block: 0 },
    look: { jacket: '#ff4fa3', yoke: '#ffe14d', stripe: '#1b1d26', pants: '#2b2d6e', pantStripe: '#ffe14d', glove: '#ffe14d', helmet: '#ff4fa3', board: ['#ff4fa3', '#ffe14d'] } },
  { name: 'SWITCH', tag: 'Clean line', rider: 1, pers: { line: 1.0, tricks: 0.15, risk: 0.03, boost: 0.7, band: 0.08, block: 0 },
    look: { jacket: '#f0f2f5', yoke: '#2f6fe0', stripe: '#2f6fe0', pants: '#2f6fe0', pantStripe: '#f0f2f5', glove: '#15181e', helmet: '#2f6fe0', board: ['#f0f2f5', '#2f6fe0'] } },
  { name: 'ECHO', tag: 'Shadow', rider: 0, pers: { line: 0.7, tricks: 0.5, risk: 0.08, boost: 0.7, band: 0.26, block: 0 },
    look: { jacket: '#22262e', yoke: '#19d3c5', stripe: '#19d3c5', pants: '#3b414d', pantStripe: '#19d3c5', glove: '#19d3c5', helmet: '#22262e', board: ['#19d3c5', '#22262e'] } },
  { name: 'DUSK', tag: 'Wildcard', rider: 2, pers: { line: 0.6, tricks: 0.6, risk: 0.2, boost: 0.5, band: 0.12, block: 0 },
    look: { jacket: '#e8a020', yoke: '#5a2a82', stripe: '#f2f2f2', pants: '#5a2a82', pantStripe: '#e8a020', glove: '#f2f2f2', helmet: '#e8a020', board: ['#e8a020', '#5a2a82'] } },
];

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export class AIRider {
  constructor(track, def, stats, lane) {
    this.track = track; this.def = def; this.pers = def.pers; this.lane = lane; this.name = def.name;
    this.ph = new RiderPhysics(track);
    this.ph.setStats(stats);
    this.inp = { steer: 0, flip: 0, jumpHeld: false, crouch: false, boost: false, grab: 0, ultra: false };
    this.t = Math.random() * 10; this.wasGr = true; this.plan = null; this.boostT = 0; this.near = false;
  }

  reset(s, d) {
    this.ph.reset(); this.ph.place(s, d, 0);
    this.inp.steer = 0; this.inp.jumpHeld = false; this.inp.boost = false; this.inp.grab = 0; this.inp.flip = 0;
    this.plan = null; this.wasGr = true;
  }

  // Decide inputs for this frame. player = the human's RiderPhysics.
  think(dt, player) {
    const ph = this.ph, P = this.pers, inp = this.inp, tr = this.track, T = TUNING;
    this.t += dt;
    const gap = ph.loc.s - player.loc.s; // + = ahead of the player
    // Rubber band: ahead -> a little more drag, behind -> a little less. Never teleports.
    ph.rubber = 1 + clamp(gap / 260, -1, 1) * P.band;
    if (ph.finished || ph.crashT > 0) { inp.jumpHeld = false; inp.boost = false; inp.grab = 0; inp.steer = 0; inp.flip = 0; return; }

    if (ph.grounded) {
      if (!this.wasGr) { this.plan = null; inp.grab = 0; inp.flip = 0; }
      // lane choice: own lane with a slow weave; blockers slide across in front of you
      let want = this.lane + Math.sin(this.t * 0.31 + this.lane) * 2.5;
      if (P.block && gap > 0 && gap < 30) want += (player.loc.d - want) * 0.8;
      const hw = tr.hwAt(ph.loc) - 2.5;
      want = clamp(want, -hw, hw);
      const rel = ph.yaw - tr.yawAt(ph.loc);
      inp.steer = clamp(rel * 2.6 - (ph.loc.d - want) * (0.04 + 0.05 * P.line), -1, 1);
      // jumps: charge on the run-in, release near the lip (not always perfectly)
      const lip = tr.nextLipDist(ph.loc.s, ph.loc.d);
      if (!inp.jumpHeld && lip < 24 && lip > 6) { inp.jumpHeld = true; this.rel = Math.max(2.5, ph.speed * (0.12 + Math.random() * 0.12 * (1 - P.line))); }
      else if (inp.jumpHeld && (lip <= this.rel || lip === Infinity)) inp.jumpHeld = false;
      // boost on the straights when there is meter to burn
      if (ph.boost > 0.35 + 0.4 * (1 - P.boost) && Math.abs(rel) < 0.25) this.boostT = 1.2 + P.boost;
      this.boostT -= dt;
      inp.boost = this.boostT > 0 && ph.boost > 0.03;
    } else {
      const a = ph.air;
      if (this.wasGr) { // just took off: plan a trick that fits the expected airtime
        const est = 0.55 + Math.max(0, ph.vel.y + ph.speed * 0.2) / T.airGravity * 1.5;
        const rate = T.spinRate * ph.m.rot;
        let halves = Math.floor(Math.max(0, est - 0.45) * rate / 180 * (0.35 + 0.65 * P.tricks));
        if (Math.random() > 0.35 + 0.65 * P.tricks) halves = 0;
        let target = halves * 180;
        if (halves > 0 && Math.random() < P.risk) target += 90;            // misjudged it: will land sideways
        this.plan = { spin: target * (Math.random() < 0.5 ? 1 : -1), grab: est > 0.85 && Math.random() < 0.3 + 0.7 * P.tricks ? 1 + ((Math.random() * 6) | 0) : 0,
          grabEnd: est * 0.62, flip: est > 2.2 && Math.random() < P.tricks * 0.5 ? (Math.random() < 0.5 ? 360 : -360) : 0 };
        inp.jumpHeld = false; inp.boost = false;
      }
      const pl = this.plan;
      if (pl) {
        inp.steer = pl.spin && Math.abs(a.spin) < Math.abs(pl.spin) - 22 ? -Math.sign(pl.spin) : 0;
        inp.flip = pl.flip && Math.abs(a.flip) < Math.abs(pl.flip) - 24 ? Math.sign(pl.flip) : 0;
        inp.grab = pl.grab && a.time < pl.grabEnd ? pl.grab : 0;
      }
    }
    this.wasGr = ph.grounded;
  }
}
