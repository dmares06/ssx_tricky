// Trick naming + scoring: spins, flips, six grabs, tweak bonus, signature (ULTRA) tricks.
// Combo multiplier and repeat decay are applied in RiderPhysics.land().

export const GRABS = [null, 'Nose Grab', 'Tail Grab', 'Method', 'Indy', 'Stalefish', 'Seatbelt'];
export const NG = 6;

export const SCORING = {
  per180: 150,        // points per half rotation of spin
  perFlip: 450,       // points per full flip
  grabBase: 120,      // points for holding a grab at all
  grabPerSec: 450,    // points per second a grab is held
  grabMinTime: 0.15,  // s before a grab counts
  tweakTime: 0.9,     // s of hold after which a grab counts as TWEAKED
  tweakBonus: 1.3,    // multiplier on that grab's points when tweaked
  airFactor: 0.25,    // score multiplier gained per second of airtime
  ultraPoints: 6000,  // signature trick
  repeatDecay: 0.7,   // each repeat of the same trick in a run is worth this much of the last
  repeatFloor: 0.3,   // ...down to this floor (variety is rewarded)
  comboWindow: 5,     // s of riding you have to land the next trick and keep the combo
  comboMax: 8,        // highest multiplier
};

const halfSpins = (a) => Math.floor((Math.abs(a.spin) + 30) / 180);
const fullFlips = (a) => Math.floor((Math.abs(a.flip) + 45) / 360);

export function trickName(a) {
  const half = halfSpins(a), flips = fullFlips(a);
  let s = a.ultraDone || a.ultra > 0 ? a.ultraName : '';
  if (flips > 0) {
    s += (s ? ' ' : '') + (flips === 2 ? 'Double ' : flips === 3 ? 'Triple ' : flips > 3 ? flips + 'x ' : '') +
      (a.flip >= 0 ? 'Frontflip' : 'Backflip');
  }
  if (half > 0) s += (s ? ' ' : '') + half * 180;
  for (let g = 1; g <= NG; g++) {
    if (a.grabTime[g] > SCORING.grabMinTime || a.grab === g) {
      s += (s ? ' ' : '') + (a.grabTime[g] > SCORING.tweakTime ? 'Tweaked ' : '') + GRABS[g];
    }
  }
  return s;
}

export function scoreAir(a) {
  const S = SCORING;
  let pts = halfSpins(a) * S.per180 + fullFlips(a) * S.perFlip;
  for (let g = 1; g <= NG; g++) {
    if (a.grabTime[g] > S.grabMinTime) pts += (S.grabBase + a.grabTime[g] * S.grabPerSec) * (a.grabTime[g] > S.tweakTime ? S.tweakBonus : 1);
  }
  pts *= 1 + a.time * S.airFactor;
  if (a.ultraDone) pts += S.ultraPoints;
  return { points: Math.round(pts / 10) * 10, name: trickName(a) || 'Air' };
}
