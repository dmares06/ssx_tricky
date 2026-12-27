// Trick naming + scoring. Stage 1: spins, flips, 3 grabs. (Combos, repeat
// decay, tweak bonus and signature tricks arrive in Stage 2.)

export const GRABS = [null, 'Nose Grab', 'Tail Grab', 'Method'];

export const SCORING = {
  per180: 150,        // points per half rotation of spin
  perFlip: 450,       // points per full flip
  grabBase: 120,      // points for holding a grab at all
  grabPerSec: 450,    // points per second a grab is held
  grabMinTime: 0.15,  // s before a grab counts
  airFactor: 0.25,    // score multiplier gained per second of airtime
};

const halfSpins = (a) => Math.floor((Math.abs(a.spin) + 30) / 180);
const fullFlips = (a) => Math.floor((Math.abs(a.flip) + 45) / 360);

export function trickName(a) {
  const half = halfSpins(a), flips = fullFlips(a);
  let s = '';
  if (flips > 0) {
    s += (flips === 2 ? 'Double ' : flips === 3 ? 'Triple ' : flips > 3 ? flips + 'x ' : '') +
      (a.flip >= 0 ? 'Frontflip' : 'Backflip');
  }
  if (half > 0) s += (s ? ' ' : '') + half * 180;
  for (let g = 1; g <= 3; g++) {
    if (a.grabTime[g] > SCORING.grabMinTime || a.grab === g) s += (s ? ' ' : '') + GRABS[g];
  }
  return s;
}

export function scoreAir(a) {
  const S = SCORING;
  let pts = halfSpins(a) * S.per180 + fullFlips(a) * S.perFlip;
  for (let g = 1; g <= 3; g++) {
    if (a.grabTime[g] > S.grabMinTime) pts += S.grabBase + a.grabTime[g] * S.grabPerSec;
  }
  pts *= 1 + a.time * S.airFactor;
  return { points: Math.round(pts / 10) * 10, name: trickName(a) || 'Air' };
}
