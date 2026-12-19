// Correctly rounded decimal string to double (strtod) in three tiers:
//
//  1. Clinger's fast path (1990): when the significand fits in 53 bits and
//     10^|q| is exactly representable, one IEEE multiply or divide is already
//     correctly rounded.
//  2. Eisel Lemire (Lemire 2021, "Number Parsing at a Gigabyte per Second"):
//     multiply the normalised 64 bit significand by a 128 bit truncated power
//     of five and read the answer off the high bits. Proven correct for up to
//     19 significant digits (Mushtak & Lemire 2023 removed the fallback case).
//  3. Exact big rational rounding: for very long inputs whose truncation is
//     ambiguous, compute D * 10^q as an exact fraction and round half to even.
//
// Every tier is exposed separately so the tests can check each against the
// others and against the engine's own Number().

import { compose, bitLength, pow10, pow5, fromBits } from './bits.js';

const MASK64 = (1n << 64n) - 1n;
const TWO53 = 1n << 53n;
const TWO52 = 1n << 52n;
const SMALLEST_POWER = -342;
const LARGEST_POWER = 308;

// 128 bit truncated powers of five, generated exactly as fast_float's script does.
const POW5_128 = [];
for (let q = SMALLEST_POWER; q <= LARGEST_POWER; q++) {
  let c;
  if (q >= 0) {
    c = pow5(q);
    while (c < 1n << 127n) c <<= 1n;
    while (c >= 1n << 128n) c >>= 1n;
  } else {
    const p = pow5(-q);
    const z = bitLength(p - 1n); // smallest z with 2^z >= p
    const b = q >= -27 ? z + 127 : 2 * z + 128;
    c = (1n << BigInt(b)) / p + 1n;
    while (c >= 1n << 128n) c >>= 1n;
  }
  POW5_128.push(c);
}

const EXACT_POW10 = [];
for (let i = 0; i <= 22; i++) EXACT_POW10.push(Number(pow10(i)));

/**
 * Parse decimal syntax into sign, significant digits and power of ten.
 * Accepts optional surrounding whitespace, sign, digits with an optional
 * point, optional exponent, and Infinity / NaN. Returns null when invalid.
 */
export function scanDecimal(str) {
  const s = String(str).trim();
  const m = /^([+-]?)(?:(Infinity)|(NaN)|(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?)$/.exec(s);
  if (!m) return null;
  const neg = m[1] === '-';
  if (m[2]) return { neg, special: Infinity };
  if (m[3]) return { neg: false, special: NaN };
  const intPart = m[4] ?? '';
  const fracPart = m[5] ?? '';
  if (intPart === '' && fracPart === '') return s === '' ? { neg: false, digits: '', q: 0 } : null;
  let exp = 0;
  if (m[6] !== undefined) {
    // Clamp absurd exponents: anything past ±10^9 is 0 or infinity anyway.
    const e = m[6].replace(/^([+-]?)0+(?=\d)/, '$1');
    exp = e.replace(/^[+-]/, '').length > 10 ? (e[0] === '-' ? -1e10 : 1e10) : parseInt(e, 10);
  }
  let digits = (intPart + fracPart).replace(/^0+/, '');
  let q = exp - fracPart.length;
  const trimmed = digits.replace(/0+$/, '');
  q += digits.length - trimmed.length;
  digits = trimmed;
  return { neg, digits, q };
}

/** Clinger's fast path. Returns undefined when it does not apply. */
export function clingerFastPath(w, q) {
  if (w > TWO53) return undefined;
  const fw = Number(w);
  if (q === 0) return fw;
  if (q > 0 && q <= 22) return fw * EXACT_POW10[q];
  if (q < 0 && q >= -22) return fw / EXACT_POW10[-q];
  if (q > 22 && q <= 22 + 15) {
    // "Disguised" fast path: move some of the power into the significand.
    const w2 = w * pow10(q - 22);
    if (w2 <= TWO53) return Number(w2) * EXACT_POW10[22];
  }
  return undefined;
}

/**
 * Eisel Lemire for 0 < w < 2^64. Returns the double |value| for w * 10^q.
 */
export function eiselLemire(w, q) {
  if (q < SMALLEST_POWER) return 0;
  if (q > LARGEST_POWER) return Infinity;
  const lz = 64 - bitLength(w);
  w <<= BigInt(lz);
  const t = POW5_128[q - SMALLEST_POWER];
  const first = w * (t >> 64n);
  let hi = first >> 64n;
  let lo = first & MASK64;
  if ((hi & 0x1ffn) === 0x1ffn) {
    // Not enough bits to decide yet: fold in the low half of the power.
    lo += (w * (t & MASK64)) >> 64n;
    if (lo > MASK64) { lo &= MASK64; hi += 1n; }
  }
  const upperbit = Number(hi >> 63n);
  let mantissa = hi >> BigInt(upperbit + 9);
  // power(q) = floor(q * log2(10)) + 63, then rebias.
  let power2 = (((152170 + 65536) * q) >> 16) + 63 + upperbit - lz + 1023;

  if (power2 <= 0) {
    // Subnormal result: shift into place and round half up on the guard bit.
    if (-power2 + 1 >= 64) return 0;
    mantissa >>= BigInt(-power2 + 1);
    mantissa += mantissa & 1n;
    mantissa >>= 1n;
    power2 = mantissa < TWO52 ? 0 : 1;
    return fromBits((BigInt(power2) << 52n) | (mantissa & (TWO52 - 1n)));
  }
  // Exactly half way between two doubles is only possible for small |q|.
  if (lo <= 1n && q >= -4 && q <= 23 && (mantissa & 3n) === 1n) {
    if (mantissa << BigInt(upperbit + 9) === hi) mantissa &= ~1n;
  }
  mantissa += mantissa & 1n;
  mantissa >>= 1n;
  if (mantissa >= TWO53) { mantissa = TWO52; power2++; }
  if (power2 >= 0x7ff) return Infinity;
  return fromBits((BigInt(power2) << 52n) | (mantissa & (TWO52 - 1n)));
}

/**
 * Exact conversion of D * 10^q (D > 0 BigInt) with round half to even.
 * Slow, simple and always right: the reference for the other tiers.
 */
export function exactToDouble(D, q) {
  if (D === 0n) return 0;
  // Quick outs keep the BigInts bounded for silly exponents.
  const nd = D.toString().length;
  if (nd + q > 310) return Infinity;
  if (nd + q < -324) return 0;
  let num = D, den = 1n;
  if (q >= 0) num *= pow10(q); else den = pow10(-q);
  // Choose e so that 2^52 <= num / (den * 2^e) < 2^53.
  let e = bitLength(num) - bitLength(den) - 53;
  const scaled = (k) => (k >= 0 ? [num, den << BigInt(k)] : [num << BigInt(-k), den]);
  for (;;) {
    const [n, d] = scaled(e);
    if (n < d << 52n) e--;
    else if (n >= d << 53n) e++;
    else break;
  }
  if (e < -1074) e = -1074; // subnormal: fewer than 53 significant bits
  const [n, d] = scaled(e);
  let qt = n / d;
  const rem2 = (n % d) * 2n;
  if (rem2 > d || (rem2 === d && (qt & 1n) === 1n)) qt++;
  if (qt === TWO53) { qt = TWO52; e++; }
  if (e > 971) return Infinity; // 2^53 * 2^971 = 2^1024
  return compose(0, qt, e);
}

/**
 * Parse a decimal string to the nearest double (ties to even).
 * Invalid syntax gives NaN; the empty string gives 0 like Number('').
 * @param {string} str
 * @param {{stats?: object}} [opts] optional counters of which tier answered
 */
export function parseDouble(str, opts = {}) {
  const r = scanDecimal(str);
  if (r === null) return NaN;
  const sign = r.neg ? -1 : 1;
  if (r.special !== undefined) return sign * r.special;
  const { digits, q } = r;
  const stats = opts.stats;
  if (digits === '') return sign * 0;
  const nd = digits.length;
  if (nd + q > 310) return sign * Infinity;
  if (nd + q < -324) return sign * 0;

  if (nd <= 19) {
    const w = BigInt(digits);
    const fast = clingerFastPath(w, q);
    if (fast !== undefined) { if (stats) stats.clinger = (stats.clinger ?? 0) + 1; return sign * fast; }
    if (stats) stats.eiselLemire = (stats.eiselLemire ?? 0) + 1;
    return sign * eiselLemire(w, q);
  }
  // Too many digits for 64 bits: the true value lies in [w, w+1) * 10^q'.
  const w = BigInt(digits.slice(0, 19));
  const q2 = q + nd - 19;
  const lo = eiselLemire(w, q2);
  const hi = eiselLemire(w + 1n, q2);
  if (lo === hi) { if (stats) stats.truncated = (stats.truncated ?? 0) + 1; return sign * lo; }
  if (stats) stats.exact = (stats.exact ?? 0) + 1;
  return sign * exactToDouble(BigInt(digits), q);
}
