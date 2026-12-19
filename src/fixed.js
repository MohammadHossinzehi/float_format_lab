// Fixed precision formatting with exact rounding: toFixed, toExponential and
// toPrecision as specified by ECMA-262 (sections 21.1.3.3, .2 and .5).
//
// The spec defines each in terms of the *exact* value of the double: pick the
// integer n minimising |n * 10^(e-f) - x|, and on a tie pick the larger n.
// That is round half up on the true binary value, which is why
// (1.005).toFixed(2) is "1.00": 1.005 is really 1.00499999999999989...

import { decompose, pow10, bitLength } from './bits.js';
import { ryuShortest } from './ryu.js';
import { ecmaLayout } from './layout.js';

/** Exact |x| as a fraction num/den with den a power of two. */
function fraction(ax) {
  const { m, e } = decompose(ax);
  return e >= 0 ? { num: m << BigInt(e), den: 1n } : { num: m, den: 1n << BigInt(-e) };
}

/** round_half_up(num / den) for positive operands. */
const roundHalfUp = (num, den) => (2n * num + den) / (2n * den);

/** floor(log10(num/den)) exactly, for num, den > 0. */
function floorLog10(num, den) {
  let e = Math.floor((bitLength(num) - bitLength(den)) * Math.log10(2));
  const ge = (k) => (k >= 0 ? num >= den * pow10(k) : num * pow10(-k) >= den);
  while (!ge(e)) e--;
  while (ge(e + 1)) e++;
  return e;
}

/**
 * n and e such that 10^(p-1) <= n < 10^p and n * 10^(e-p+1) is the closest
 * such number to |x| (ties to larger n). Returns digits padded to p.
 */
function precisionDigits(ax, p) {
  const { num, den } = fraction(ax);
  let e = floorLog10(num, den);
  const scale = e - p + 1; // n ≈ x / 10^scale
  let n = scale >= 0 ? roundHalfUp(num, den * pow10(scale)) : roundHalfUp(num * pow10(-scale), den);
  if (n === pow10(p)) { n /= 10n; e++; }
  return { digits: n.toString(), e };
}

function checkFinite(x, name) {
  if (typeof x !== 'number') throw new TypeError(`${name}: expected a number`);
}

/** Number.prototype.toFixed reimplemented exactly. */
export function toFixed(x, fractionDigits = 0) {
  checkFinite(x, 'toFixed');
  const f = Math.trunc(fractionDigits);
  if (!(f >= 0 && f <= 100)) throw new RangeError('toFixed: digits must be in 0..100');
  if (Number.isNaN(x)) return 'NaN';
  let neg = false;
  if (x < 0) { neg = true; x = -x; }
  if (x >= 1e21 || !Number.isFinite(x)) return (neg ? '-' : '') + toShortestString(x);
  let n = 0n;
  if (x !== 0) {
    const { num, den } = fraction(x);
    n = roundHalfUp(num * pow10(f), den);
  }
  let m = n.toString();
  if (f !== 0) {
    m = m.padStart(f + 1, '0');
    m = m.slice(0, m.length - f) + '.' + m.slice(m.length - f);
  }
  return (neg ? '-' : '') + m;
}

/** Number.prototype.toExponential reimplemented exactly. */
export function toExponential(x, fractionDigits) {
  checkFinite(x, 'toExponential');
  if (Number.isNaN(x)) return 'NaN';
  let neg = false;
  if (x < 0) { neg = true; x = -x; }
  if (!Number.isFinite(x)) return (neg ? '-' : '') + 'Infinity';
  let digits, e;
  if (fractionDigits === undefined) {
    if (x === 0) { digits = '0'; e = 0; }
    else { const r = ryuShortest(x); digits = r.digits; e = r.point - 1; }
  } else {
    const f = Math.trunc(fractionDigits);
    if (!(f >= 0 && f <= 100)) throw new RangeError('toExponential: digits must be in 0..100');
    if (x === 0) { digits = '0'.repeat(f + 1); e = 0; }
    else ({ digits, e } = precisionDigits(x, f + 1));
  }
  const body = digits.length === 1 ? digits : digits[0] + '.' + digits.slice(1);
  return (neg ? '-' : '') + body + 'e' + (e < 0 ? '-' : '+') + Math.abs(e);
}

/** Number.prototype.toPrecision reimplemented exactly. */
export function toPrecision(x, precision) {
  checkFinite(x, 'toPrecision');
  if (precision === undefined) return toShortestString(x);
  const p = Math.trunc(precision);
  if (Number.isNaN(x)) return 'NaN';
  if (!(p >= 1 && p <= 100)) throw new RangeError('toPrecision: precision must be in 1..100');
  let neg = false;
  if (x < 0) { neg = true; x = -x; }
  if (!Number.isFinite(x)) return (neg ? '-' : '') + 'Infinity';
  let digits, e;
  if (x === 0) { digits = '0'.repeat(p); e = 0; }
  else ({ digits, e } = precisionDigits(x, p));
  const sign = neg ? '-' : '';
  if (e < -6 || e >= p) {
    const body = p === 1 ? digits : digits[0] + '.' + digits.slice(1);
    return sign + body + 'e' + (e < 0 ? '-' : '+') + Math.abs(e);
  }
  if (e === p - 1) return sign + digits;
  if (e >= 0) return sign + digits.slice(0, e + 1) + '.' + digits.slice(e + 1);
  return sign + '0.' + '0'.repeat(-(e + 1)) + digits;
}

/** Number.prototype.toString() (radix 10) built on Ryu. */
export function toShortestString(x) {
  if (Number.isNaN(x)) return 'NaN';
  if (x === 0) return '0';
  if (!Number.isFinite(x)) return x > 0 ? 'Infinity' : '-Infinity';
  const { digits, point } = ryuShortest(x);
  return ecmaLayout(x < 0, digits, point);
}
