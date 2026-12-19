// Shortest round trip digits by the free format algorithm of Steele & White
// ("Dragon4", 1990) in the formulation of Burger & Dybvig (1996).
//
// Everything is exact BigInt arithmetic: the value v and the half way points to
// its neighbours, v- and v+, are scaled to integers r/s, m-/s and m+/s, and
// digits are peeled off until the remaining interval permits stopping. It is
// slow but obviously correct, which makes it the reference oracle for Ryu.

import { decompose, HIDDEN_BIT, pow10 } from './bits.js';

const MIN_EXP = -1074;
const LOG10_2 = Math.log10(2);

/**
 * Shortest digits that round trip to |x| under round half to even input.
 * @param {number} x finite and non zero
 * @returns {{digits:string, point:number}} value = 0.digits * 10^point
 */
export function dragon4Shortest(x) {
  const ax = Math.abs(x);
  const { m: f, e } = decompose(ax);
  const even = (f & 1n) === 0n; // ties go to even, so even values own their bounds
  // Lower gap is half as large when f is a power of two (except at the bottom).
  const lowerTight = f === HIDDEN_BIT && e > MIN_EXP;

  let r, s, mPlus, mMinus;
  if (e >= 0) {
    const be = 1n << BigInt(e);
    if (!lowerTight) { r = f * be * 2n; s = 2n; mPlus = be; mMinus = be; }
    else { r = f * be * 4n; s = 4n; mPlus = be * 2n; mMinus = be; }
  } else {
    if (!lowerTight) { r = f * 2n; s = 1n << BigInt(1 - e); mPlus = 1n; mMinus = 1n; }
    else { r = f * 4n; s = 1n << BigInt(2 - e); mPlus = 2n; mMinus = 1n; }
  }

  // Estimate k = ceil(log10(v)) from the binary exponent, then fix it up.
  const bitLen = f.toString(2).length;
  let k = Math.ceil((e + bitLen - 1) * LOG10_2 - 1e-10) || 0; // avoid -0
  if (k >= 0) s *= pow10(k);
  else { const p = pow10(-k); r *= p; mPlus *= p; mMinus *= p; }

  const highOk = (a, b) => (even ? a >= b : a > b);
  while (highOk(r + mPlus, s)) { s *= 10n; k++; }
  while (!highOk((r + mPlus) * 10n, s)) { r *= 10n; mPlus *= 10n; mMinus *= 10n; k--; }

  const out = [];
  for (;;) {
    r *= 10n; mPlus *= 10n; mMinus *= 10n;
    let d = Number(r / s);
    r %= s;
    const tc1 = even ? r <= mMinus : r < mMinus;
    const tc2 = highOk(r + mPlus, s);
    if (!tc1 && !tc2) { out.push(d); continue; }
    if (tc1 && tc2) {
      const twice = r * 2n;
      if (twice > s || (twice === s && (d & 1) === 1)) d++;
    } else if (tc2) d++;
    out.push(d);
    break;
  }
  // Defensive carry propagation (cannot trigger for binary64, but is cheap).
  for (let i = out.length - 1; i > 0 && out[i] === 10; i--) { out[i] = 0; out[i - 1]++; }
  if (out[0] === 10) { out[0] = 1; k++; }
  return { digits: out.join('').replace(/0+$/, '') || '0', point: k };
}

