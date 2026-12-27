// Custom arcade riding model. Not a rigid-body sim: the board has a speed
// along its heading, sticks to the snow until the terrain falls away, and
// flies on a floaty ballistic arc. All feel numbers live in TUNING.
import * as THREE from './three.js';
import { scoreAir, trickName, SCORING, NG } from './tricks.js';

export const TUNING = {
  // --- ground speed ---
  slopeGravity: 22,      // m/s^2 pull along the slope (real g is 9.8; higher = snappier accel)
  drag: 0.0072,          // quadratic drag; cruise speed ~ sqrt(slopeGravity*sin(pitch)/drag)
  crouchDragMult: 0.82,  // drag multiplier while crouched (tuck = a bit faster)
  minSpeed: 7,           // below this the board gets pushed (you are ALWAYS moving)
  minSpeedPush: 9,       // m/s^2 push when under minSpeed
  startSpeed: 15,        // m/s handed to the rider on GO
  // --- steering ---
  turnRateSlow: 2.3,     // rad/s yaw rate at low speed
  turnRateFast: 1.25,    // rad/s yaw rate at/above turnSpeedRef
  turnSpeedRef: 45,      // m/s where steering reaches turnRateFast
  steerResponse: 7,      // how fast steer input ramps (1/s) -> carve smoothness
  carveFree: 0.55,       // steer amount that costs no speed (gentle carving is free)
  carveScrub: 0.5,       // speed scrub for carving harder than carveFree
  fallLinePull: 2.4,     // how hard banks/walls turn the board back downhill
  wallSteerCut: 0.92,    // share of steering removed when you steer INTO a bank (walls funnel you back)
  maxRelHeading: 1.05,   // rad; max angle between board and track direction (no riding backwards)
  // --- jumping ---
  chargeTime: 0.7,       // s of crouch to reach full jump charge
  jumpBase: 3.5,         // m/s pop from a tap
  jumpCharge: 4.0,       // extra m/s pop at full charge
  perfectWindow: 0.22,   // s before a lip that counts as a PERFECT release
  perfectBonus: 1.3,     // jump power multiplier on PERFECT
  lateJumpMult: 0.6,     // share of charge you still get if you ride off the lip holding crouch
  stick: 1.25,           // >1 = board hugs crests longer before going airborne
  landStick: 0.15,       // s after a landing during which only a real lip can re-launch you
  // --- air ---
  airGravity: 11,        // m/s^2 while airborne (the "float": lower = more hang time)
  spinRate: 430,         // deg/s yaw spin at full input
  flipRate: 330,         // deg/s flip at full input
  rotAccel: 3200,        // deg/s^2; how crisply rotation starts and stops
  autoLevelFlip: 35,     // deg; within this of upright (no input) the flip eases level
  autoLevelSpin: 22,     // deg; within this of a clean 180 multiple the spin eases straight
  // --- landing (degrees off a clean 0/180 spin, or off upright for flips) ---
  cleanSpin: 42, sketchySpin: 68,
  cleanFlip: 45, sketchyFlip: 75,
  downhillBonus: 0.1,    // landing windows widen by up to this fraction on steep downhill landings
  sketchySpeedKeep: 0.8, // speed kept on a sketchy landing
  hardImpact: 16,        // m/s into the snow that counts as a slam (extra speed loss + shake)
  crashTime: 2.3,        // s of tumbling before you are riding again
  // --- boost ---
  boostAccel: 10,        // m/s^2 while boosting
  boostDrain: 0.22,      // meter/s while boosting (full meter ~4.5 s)
  boostDecay: 0.012,     // meter/s passive decay (use it or lose it, slowly)
  boostStart: 0.35,      // meter you start a run with
  boostPerPoint: 1 / 4000, // meter gained per trick point landed
  boostCleanLanding: 0.04, // meter for any clean landing
  boostNearMiss: 0.08,   // meter for buzzing past a rival
  // --- signature (ULTRA) trick ---
  ultraMeter: 0.9,       // boost meter needed to start one (the meter decays, so "full" has some slack)
  ultraTime: 1.7,        // s the signature trick takes; land before it ends and you crash
};

const D2R = Math.PI / 180;
const wrapPi = (a) => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };
const wrapDeg = (a, period) => { a = (a + period / 2) % period; if (a < 0) a += period; return a - period / 2; };
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const approach = (v, target, maxDelta) => v + clamp(target - v, -maxDelta, maxDelta);

const E = 0.6; // terrain sample spacing (m)

export class RiderPhysics {
  constructor(track, onEvent) {
    this.track = track;
    this.onEvent = onEvent || (() => {});
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.normal = new THREE.Vector3(0, 1, 0);
    this.fwd = new THREE.Vector3(0, 0, 1); // surface-aligned forward (for the rig)
    this.loc = track.newLoc();
    this._loc2 = track.newLoc();
    this.air = { time: 0, spin: 0, flip: 0, spinVel: 0, flipVel: 0, grab: 0,
      grabTime: new Float32Array(NG + 1), heading: 0, name: '', lastKey: -1,
      ultra: 0, ultraDone: false, ultraName: 'Ultra' };
    this.m = { drag: 1, boost: 1, jump: 1, rot: 1, land: 1 };
    this.rubber = 1; // AI rubber-band drag multiplier
    this.repeats = new Map();
    this.reset();
  }

  reset() {
    this.loc.i = 0;
    this.place(this.track.startS, 0, 0);
    this.boost = TUNING.boostStart;
    this.score = 0; this.bestTrick = 0; this.bestTrickName = ''; this.crashes = 0;
    this.topSpeed = 0; this.finished = false; this.airCount = 0; this.finishTime = 0;
    this.combo = 0; this.comboT = 0; this.bestCombo = 0; this.repeats.clear();
  }

  // Rider stats (1..5) -> feel multipliers. 3 is neutral.
  setStats(st) {
    this.m.drag = 1.12 - 0.04 * st.speed; this.m.boost = 0.88 + 0.04 * st.speed;
    this.m.jump = 0.85 + 0.05 * st.air; this.m.rot = 0.82 + 0.06 * st.tricks; this.m.land = 0.82 + 0.06 * st.stability;
  }

  place(s, d, speed) {
    const tr = this.track;
    tr.pointAt(s, d, this.pos);
    tr.locate(this.pos.x, this.pos.z, this.loc);
    this.yaw = tr.yawAt(this.loc);
    this.heading = this.yaw;
    this.speed = speed;
    this.vel.set(0, 0, 0);
    this.grounded = true;
    this.steer = 0; this.charge = 0; this.crashT = 0; this.wobble = 0;
    this.dF = 0; this.dR = 0; this.yFree = this.pos.y;
    this.prevJump = false; this.boosting = false; this.crouching = false;
    this.stuckT = 0; this.stuckS = s; this.edgeHit = false; this.landT = 0;
    this.air.time = 0; this.air.spin = 0; this.air.flip = 0; this.air.grab = 0;
    this.air.spinVel = 0; this.air.flipVel = 0; this.air.ultra = 0; this.air.ultraDone = false; this.prevUltra = false;
  }

  respawn() {
    const s = clamp(this.loc.s, this.track.startS, this.track.total - 20);
    this.place(s, 0, 10);
    this.onEvent('respawn');
  }

  // inp: { steer -1..1 (+right), flip -1..1 (+front), jumpHeld, crouch, boost, grab 0..3 }
  step(dt, inp) {
    const T = TUNING;
    const ctrl = this.crashT <= 0 && !this.finished;
    this.steer = approach(this.steer, ctrl ? inp.steer : 0, T.steerResponse * dt);
    if (this.wobble > 0) this.wobble -= dt;

    if (this.crashT > 0) {
      this.crashT -= dt;
      if (this.crashT <= 0) { this.speed = Math.max(this.speed, 9); this.onEvent('recover'); }
    }

    this.boosting = ctrl && inp.boost && this.boost > 0;
    if (this.boosting) this.boost = Math.max(0, this.boost - T.boostDrain * dt);
    else this.boost = Math.max(0, this.boost - T.boostDecay * dt);

    if (this.grounded && this.comboT > 0) { this.comboT -= dt; if (this.comboT <= 0) this.combo = 0; }
    if (this.grounded) this.stepGround(dt, inp, ctrl);
    else this.stepAir(dt, inp, ctrl);
    this.prevJump = inp.jumpHeld; this.prevUltra = !!inp.ultra;

    if (this.speed > this.topSpeed) this.topSpeed = this.speed;

    // Never stuck: no real progress for 3 s -> pop back to the centre line.
    if (ctrl) {
      this.stuckT += dt;
      if (Math.abs(this.loc.s - this.stuckS) > 3) { this.stuckS = this.loc.s; this.stuckT = 0; }
      else if (this.stuckT > 3) this.respawn();
    }
    if (!this.finished && this.loc.s >= this.track.finishS) {
      this.finished = true;
      this.onEvent('finish');
    }
  }

  sample(x, z) {
    this._loc2.i = this.loc.i;
    return this.track.heightAt(x, z, this._loc2);
  }

  stepGround(dt, inp, ctrl) {
    const T = TUNING, tr = this.track, p = this.pos;
    let sp = this.speed;

    // --- steering ---
    const turn = T.turnRateSlow + (T.turnRateFast - T.turnRateSlow) * clamp(sp / T.turnSpeedRef, 0, 1);
    let steer = this.steer;
    const edge = Math.abs(this.loc.d) - tr.hwAt(this.loc);
    if (edge > 0 && steer * this.loc.d > 0) steer *= 1 - T.wallSteerCut * clamp(edge / 2.5, 0, 1);
    this.yaw -= steer * turn * dt;
    this.yaw += T.fallLinePull * clamp(this.dR, -2.5, 2.5) * clamp(sp / 8, 0, 1) * dt;
    const trackYaw = tr.yawAt(this.loc);
    const rel = clamp(wrapPi(this.yaw - trackYaw), -T.maxRelHeading, T.maxRelHeading);
    this.yaw = trackYaw + rel;
    this.heading = this.yaw;

    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const rx = -fz, rz = fx;

    // --- terrain samples (backward-looking so a lip never bends the ramp) ---
    const h0 = tr.heightAt(p.x, p.z, this.loc);
    const h1 = this.sample(p.x - fx * E, p.z - fz * E);
    const h2 = this.sample(p.x - fx * 2 * E, p.z - fz * 2 * E);
    const hR = this.sample(p.x + rx * E, p.z + rz * E);
    const hL = this.sample(p.x - rx * E, p.z - rz * E);
    const dF = (h0 - h1) / E, dFprev = (h1 - h2) / E;
    this.dR = (hR - hL) / (2 * E);

    // --- launch: the ground curves away faster than gravity can follow ---
    const kappa = (dF - dFprev) / E;
    if (this.landT > 0) this.landT -= dt;
    if (kappa * sp * sp < -T.airGravity * T.stick * (this.landT > 0 ? 6 : 1) && sp > 4) {
      const inv = 1 / Math.sqrt(1 + dFprev * dFprev);
      this.vel.set(fx * inv * sp, dFprev * inv * sp, fz * inv * sp);
      p.y = Math.max(this.yFree, h0);
      if (ctrl && this.charge > 0.05) { // rode off the lip still crouched: late pop
        this.vel.y += (T.jumpBase + T.jumpCharge * this.charge) * T.lateJumpMult * this.m.jump;
        this.onEvent('jump', { perfect: false, late: true });
      }
      this.takeoff();
      return;
    }
    this.dF = dF;

    const inv = 1 / Math.sqrt(1 + dF * dF);
    const ftx = fx * inv, fty = dF * inv, ftz = fz * inv;
    this.fwd.set(ftx, fty, ftz);
    this.normal.set(-dF * fx - this.dR * rx, 1, -dF * fz - this.dR * rz).normalize();

    // --- speed ---
    this.crouching = ctrl && (inp.crouch || inp.jumpHeld);
    let a = -T.slopeGravity * fty;
    if (this.crashT > 0) a = -sp * 1.6 + 5;
    else if (this.finished) a = -sp * 1.4 - 3;
    else {
      a -= T.drag * this.m.drag * this.rubber * sp * sp * (this.crouching ? T.crouchDragMult : 1);
      a -= T.carveScrub * Math.max(0, Math.abs(this.steer) - T.carveFree) * sp;
      if (this.boosting) a += T.boostAccel * this.m.boost;
      if (sp < T.minSpeed) a += T.minSpeedPush;
    }
    sp = Math.max(0, sp + a * dt);
    this.speed = sp;

    // --- move, then snap to the snow ---
    p.x += ftx * sp * dt; p.z += ftz * sp * dt;
    this.yFree = p.y + fty * sp * dt;
    p.y = tr.heightAt(p.x, p.z, this.loc);
    this.vel.set(ftx * sp, fty * sp, ftz * sp);
    this.containEdges();

    // --- jump: hold to charge, release to pop ---
    if (ctrl) {
      if (inp.jumpHeld) this.charge = Math.min(1, this.charge + dt / T.chargeTime);
      else if (this.prevJump) {
        let jv = (T.jumpBase + T.jumpCharge * this.charge) * this.m.jump;
        const lip = tr.nextLipDist(this.loc.s, this.loc.d);
        const perfect = lip <= Math.max(3.5, sp * T.perfectWindow);
        if (perfect) jv *= T.perfectBonus;
        this.vel.addScaledVector(this.normal, jv);
        this.onEvent('jump', { perfect, late: false });
        this.takeoff();
      } else this.charge = 0;
    } else this.charge = 0;
  }

  takeoff() {
    const a = this.air;
    this.grounded = false;
    this.charge = 0;
    a.time = 0; a.spin = 0; a.flip = 0; a.spinVel = 0; a.flipVel = 0; a.grab = 0;
    a.grabTime.fill(0); a.ultra = 0; a.ultraDone = false;
    a.heading = Math.atan2(this.vel.x, this.vel.z);
    a.name = ''; a.lastKey = -1;
    this.heading = a.heading;
    this.airCount++;
  }

  stepAir(dt, inp, ctrl) {
    const T = TUNING, tr = this.track, p = this.pos, v = this.vel, a = this.air;
    v.y -= T.airGravity * dt;
    p.addScaledVector(v, dt);
    a.time += dt;
    this.speed = Math.sqrt(v.x * v.x + v.z * v.z);
    this.crouching = false;

    if (ctrl) {
      // Rotation: fast ramp up, crisp stop, light magnetism toward clean angles.
      // Signature trick: needs a full meter, takes ultraTime, locks rotation while it plays.
      if (inp.ultra && !this.prevUltra && this.boost >= T.ultraMeter && a.ultra === 0 && !a.ultraDone) { a.ultra = 1e-4; this.onEvent('ultra'); }
      if (a.ultra > 0) { a.ultra += dt; if (a.ultra >= T.ultraTime) { a.ultra = 0; a.ultraDone = true; } }
      const free = a.ultra > 0 ? 0 : 1;
      a.spinVel = approach(a.spinVel, -inp.steer * T.spinRate * this.m.rot * free, T.rotAccel * dt);
      a.flipVel = approach(a.flipVel, inp.flip * T.flipRate * this.m.rot * free, T.rotAccel * dt);
      a.spin += a.spinVel * dt;
      a.flip += a.flipVel * dt;
      if (inp.flip === 0) {
        const off = wrapDeg(a.flip, 360);
        if (Math.abs(off) < T.autoLevelFlip) a.flip -= off * Math.min(1, 7 * dt);
      }
      if (inp.steer === 0) {
        const off = wrapDeg(a.spin, 180);
        if (Math.abs(off) < T.autoLevelSpin) a.spin -= off * Math.min(1, 7 * dt);
      }
      a.grab = a.ultra > 0 ? 0 : inp.grab;
      if (a.grab) a.grabTime[a.grab] += dt;
      // Live trick name (only rebuilt when it changes).
      const key = trickKey(a);
      if (key !== a.lastKey) { a.lastKey = key; a.name = trickName(a); this.onEvent('trick', a.name); }
    }

    this.containEdges();
    const h = tr.heightAt(p.x, p.z, this.loc);
    if (p.y <= h && a.time > 0.05) this.land(h, ctrl);
  }

  land(h, ctrl) {
    const T = TUNING, p = this.pos, v = this.vel, a = this.air, n = this.normal;
    p.y = h;
    const hd = Math.atan2(v.x, v.z);
    const fx = Math.sin(hd), fz = Math.cos(hd), rx = -fz, rz = fx;
    const dF = (this.sample(p.x + fx * E, p.z + fz * E) - this.sample(p.x - fx * E, p.z - fz * E)) / (2 * E);
    const dR = (this.sample(p.x + rx * E, p.z + rz * E) - this.sample(p.x - rx * E, p.z - rz * E)) / (2 * E);
    n.set(-dF * fx - dR * rx, 1, -dF * fz - dR * rz).normalize();
    const impact = -v.dot(n);
    v.addScaledVector(n, impact); // keep only the along-surface part
    let sp = v.length();
    this.yaw = Math.atan2(v.x, v.z);
    this.heading = this.yaw;
    this.dF = dF; this.dR = dR; this.yFree = h;
    this.grounded = true;
    this.landT = T.landStick;

    let quality = 'none', points = 0;
    if (ctrl) {
      const spinErr = Math.abs(wrapDeg(a.spin, 180)), flipErr = Math.abs(wrapDeg(a.flip, 360));
      const widen = (1 + T.downhillBonus * clamp(-dF / 0.5, 0, 1)) * this.m.land; // steep downhill = safer; stability stat widens too
      const res = scoreAir(a);
      const didTrick = res.points > 0 || spinErr > 1 || flipErr > 1;
      if (spinErr > T.sketchySpin * widen || flipErr > T.sketchyFlip * widen || a.ultra > 0) quality = 'crash';
      else if (spinErr > T.cleanSpin * widen || flipErr > T.cleanFlip * widen || a.grab) quality = 'sketchy';
      else quality = didTrick || a.time > 0.9 ? 'clean' : 'none';

      let combo = 0, decayed = false;
      if (quality === 'crash') {
        this.crashT = T.crashTime; this.boost = 0; this.crashes++;
        this.combo = 0; this.comboT = 0;
        sp *= 0.6;
      } else {
        if (res.points > 0) { // variety + chaining: repeats decay, consecutive tricks multiply
          const n = this.repeats.get(res.name) || 0;
          this.repeats.set(res.name, n + 1);
          decayed = n > 0;
          this.combo = Math.min(SCORING.comboMax, this.combo + 1); this.comboT = SCORING.comboWindow;
          if (this.combo > this.bestCombo) this.bestCombo = this.combo;
          combo = this.combo;
          points = res.points * Math.max(SCORING.repeatFloor, Math.pow(SCORING.repeatDecay, n)) * combo * (quality === 'sketchy' ? 0.5 : 1);
          points = Math.round(points / 10) * 10;
        }
        if (quality === 'sketchy') { sp *= T.sketchySpeedKeep; this.wobble = 0.7; }
        if (impact > T.hardImpact) sp *= 0.92;
        this.score += points;
        if (points > this.bestTrick) { this.bestTrick = points; this.bestTrickName = res.name; }
        this.boost = Math.min(1, this.boost + points * T.boostPerPoint +
          (quality === 'clean' ? T.boostCleanLanding : 0));
        if (a.ultraDone) this.boost = 1; // a landed signature trick refills the meter
      }
      this.onEvent('land', { quality, points, name: res.name, airtime: a.time, impact, combo, decayed, ultra: a.ultraDone });
    }
    this.speed = sp;
    a.grab = 0;
  }

  // Invisible funnel: the berm does most of the work; this is the hard stop.
  containEdges() {
    const tr = this.track, loc = this.loc;
    tr.locate(this.pos.x, this.pos.z, loc);
    const lim = tr.hwAt(loc) + tr.edgeLimit;
    if (Math.abs(loc.d) > lim) {
      const sgn = Math.sign(loc.d), over = Math.abs(loc.d) - lim;
      const rx = tr.rightX(loc), rz = tr.rightZ(loc);
      this.pos.x -= rx * sgn * over; this.pos.z -= rz * sgn * over;
      if (this.grounded) {
        this.yaw = tr.yawAt(loc) + sgn * 0.4;
        if (!this.edgeHit) { this.speed *= 0.85; this.onEvent('bump'); }
      } else {
        const lat = this.vel.x * rx + this.vel.z * rz;
        if (lat * sgn > 0) { this.vel.x -= rx * lat * 1.3; this.vel.z -= rz * lat * 1.3; }
      }
      this.edgeHit = true;
    } else this.edgeHit = false;
  }
}

function trickKey(a) {
  const half = Math.floor((Math.abs(a.spin) + 30) / 180);
  const flips = Math.floor((Math.abs(a.flip) + 45) / 360);
  let k = half + flips * 32 + (a.flip >= 0 ? 0 : 1024) + a.grab * 2048 + (a.ultra > 0 || a.ultraDone ? 16384 : 0);
  for (let g = 1; g <= NG; g++) k += (a.grabTime[g] > SCORING.tweakTime ? 2 : a.grabTime[g] > SCORING.grabMinTime ? 1 : 0) * Math.pow(4, g) * 32768;
  return k;
}
