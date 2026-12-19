// Ryu: shortest round trip float to string (Ulf Adams, PLDI 2018).
//
// Instead of carrying exact rationals like Dragon4, Ryu multiplies the three
// candidates 4m-1-δ, 4m and 4m+2 by a precomputed 125 bit approximation of
// 2^k / 5^q (or 5^i / 2^k) and shifts. The paper proves the truncated products
// are exact enough to pick the shortest decimal in the rounding interval, and
// it tracks whether discarded digits were all zero so ties are broken exactly.
//
// The original works in 64 bit limbs; here BigInt plays that role, and the
// tables are generated at load time from their definitions instead of being
// pasted in, which keeps the derivation visible.

import { fields, pow5, bitLength } from './bits.js';

const POW5_INV_BITCOUNT = 125;
const POW5_BITCOUNT = 125;
const MANTISSA_BITS = 52;
const BIAS = 1023;

// pow5bits(e) = number of bits of 5^e, i.e. ceil(log2(5^e)) for e > 0, 1 for e = 0.
const pow5bits = (e) => bitLength(pow5(e));
// floor(log10(2^e)) and floor(log10(5^e)) for the ranges Ryu needs.
const log10Pow2 = (e) => Math.floor((e * 78913) / 262144);
const log10Pow5 = (e) => Math.floor((e * 732923) / 1048576);

const POW5_INV_SPLIT = [];
for (let q = 0; q <= 341; q++) {
  // ceil-ish reciprocal: floor(2^(bits-1+125) / 5^q) + 1, exactly as in ryu/d2s.
  POW5_INV_SPLIT[q] = (1n << BigInt(pow5bits(q) - 1 + POW5_INV_BITCOUNT)) / pow5(q) + 1n;
}
const POW5_SPLIT = [];
for (let i = 0; i <= 325; i++) {
  // top 125 bits of 5^i (exact for small i, left aligned).
  const shift = pow5bits(i) - POW5_BITCOUNT;
  POW5_SPLIT[i] = shift >= 0 ? pow5(i) >> BigInt(shift) : pow5(i) << BigInt(-shift);
}

function pow5Factor(v) {
  let c = 0;
  while (v % 5n === 0n) { v /= 5n; c++; }
  return c;
}
const multipleOfPowerOf5 = (v, p) => pow5Factor(v) >= p;
const multipleOfPowerOf2 = (v, p) => (v & ((1n << BigInt(p)) - 1n)) === 0n;

/**
 * Shortest round trip digits of |x| (finite, non zero).
 * @returns {{digits:string, point:number}} value = 0.digits * 10^point
 */
export function ryuShortest(x) {
  const { biasedExponent, fraction } = fields(x);
  let e2, m2;
  if (biasedExponent === 0) { e2 = 1 - BIAS - MANTISSA_BITS - 2; m2 = fraction; }
  else { e2 = biasedExponent - BIAS - MANTISSA_BITS - 2; m2 = (1n << 52n) | fraction; }
  const even = (m2 & 1n) === 0n;
  const acceptBounds = even;

  const mv = 4n * m2;
  // The lower neighbour is closer when the fraction is zero (power of two).
  const mmShift = fraction !== 0n || biasedExponent <= 1 ? 1n : 0n;
  const mp = mv + 2n;
  const mm = mv - 1n - mmShift;

  let vr, vp, vm, e10;
  let vmIsTrailingZeros = false;
  let vrIsTrailingZeros = false;

  if (e2 >= 0) {
    const q = log10Pow2(e2) - (e2 > 3 ? 1 : 0);
    e10 = q;
    const k = POW5_INV_BITCOUNT + pow5bits(q) - 1;
    const i = BigInt(-e2 + q + k);
    const mul = POW5_INV_SPLIT[q];
    vr = (mv * mul) >> i; vp = (mp * mul) >> i; vm = (mm * mul) >> i;
    if (q <= 21) {
      if (mv % 5n === 0n) vrIsTrailingZeros = multipleOfPowerOf5(mv, q);
      else if (acceptBounds) vmIsTrailingZeros = multipleOfPowerOf5(mm, q);
      else vp -= multipleOfPowerOf5(mp, q) ? 1n : 0n;
    }
  } else {
    const q = log10Pow5(-e2) - (-e2 > 1 ? 1 : 0);
    e10 = q + e2;
    const i = -e2 - q;
    const k = pow5bits(i) - POW5_BITCOUNT;
    const j = BigInt(q - k);
    const mul = POW5_SPLIT[i];
    vr = (mv * mul) >> j; vp = (mp * mul) >> j; vm = (mm * mul) >> j;
    if (q <= 1) {
      // mv has at least q trailing zero bits; the product is an integer here.
      vrIsTrailingZeros = true;
      if (acceptBounds) vmIsTrailingZeros = mmShift === 1n;
      else vp -= 1n;
    } else if (q < 63) {
      vrIsTrailingZeros = multipleOfPowerOf2(mv, q);
    }
  }

  let removed = 0;
  let lastRemovedDigit = 0n;
  let output;
  if (vmIsTrailingZeros || vrIsTrailingZeros) {
    // Slow path: digits we drop might all be zero, which matters for ties.
    while (vp / 10n > vm / 10n) {
      vmIsTrailingZeros &&= vm % 10n === 0n;
      vrIsTrailingZeros &&= lastRemovedDigit === 0n;
      lastRemovedDigit = vr % 10n;
      vr /= 10n; vp /= 10n; vm /= 10n; removed++;
    }
    if (vmIsTrailingZeros) {
      while (vm % 10n === 0n) {
        vrIsTrailingZeros &&= lastRemovedDigit === 0n;
        lastRemovedDigit = vr % 10n;
        vr /= 10n; vp /= 10n; vm /= 10n; removed++;
      }
    }
    if (vrIsTrailingZeros && lastRemovedDigit === 5n && vr % 2n === 0n) lastRemovedDigit = 4n; // half to even
    const roundUp = (vr === vm && (!acceptBounds || !vmIsTrailingZeros)) || lastRemovedDigit >= 5n;
    output = vr + (roundUp ? 1n : 0n);
  } else {
    // Common path: no exact ties possible, plain round half up on the last digit.
    let roundUp = false;
    while (vp / 10n > vm / 10n) {
      roundUp = vr % 10n >= 5n;
      vr /= 10n; vp /= 10n; vm /= 10n; removed++;
    }
    output = vr + (vr === vm || roundUp ? 1n : 0n);
  }
  const exp = e10 + removed; // value = output * 10^exp
  let digits = output.toString();
  const point = exp + digits.length;
  digits = digits.replace(/0+$/, '') || '0';
  return { digits, point };
}
