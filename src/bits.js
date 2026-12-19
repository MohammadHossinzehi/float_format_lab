// IEEE 754 binary64 plumbing shared by every algorithm in this library.
// All wide arithmetic is done with BigInt so that nothing silently rounds.

const buf = new DataView(new ArrayBuffer(8));

export const MANTISSA_BITS = 52;
export const EXPONENT_BIAS = 1023;
export const HIDDEN_BIT = 1n << 52n;
export const MANTISSA_MASK = HIDDEN_BIT - 1n;

/** Raw 64 bit pattern of a double as an unsigned BigInt. */
export function toBits(x) {
  buf.setFloat64(0, x);
  return buf.getBigUint64(0);
}

/** Double whose 64 bit pattern is `bits`. */
export function fromBits(bits) {
  buf.setBigUint64(0, BigInt.asUintN(64, bits));
  return buf.getFloat64(0);
}

/**
 * Split a double into its raw fields.
 * @returns {{sign:number, biasedExponent:number, fraction:bigint}}
 */
export function fields(x) {
  const b = toBits(x);
  return {
    sign: Number(b >> 63n),
    biasedExponent: Number((b >> 52n) & 0x7ffn),
    fraction: b & MANTISSA_MASK,
  };
}

/**
 * Exact value of a finite, non zero |x| as m * 2^e with m an integer.
 * Normal numbers get the hidden bit; subnormals use the minimum exponent.
 */
export function decompose(x) {
  const { biasedExponent, fraction } = fields(x);
  if (biasedExponent === 0x7ff) throw new RangeError('decompose: not finite');
  if (biasedExponent === 0) return { m: fraction, e: 1 - EXPONENT_BIAS - MANTISSA_BITS };
  return { m: fraction | HIDDEN_BIT, e: biasedExponent - EXPONENT_BIAS - MANTISSA_BITS };
}

/**
 * Build a double from sign, integer significand q (< 2^53) and exponent e,
 * where the value is q * 2^e and the pair is already correctly rounded.
 * Handles subnormals (q < 2^52 with e = -1074) and overflow to infinity.
 */
export function compose(sign, q, e) {
  let bits;
  if (q === 0n) bits = 0n;
  else if (q >= HIDDEN_BIT) {
    const biased = BigInt(e + EXPONENT_BIAS + MANTISSA_BITS);
    bits = biased >= 0x7ffn ? 0x7ffn << 52n : (biased << 52n) | (q & MANTISSA_MASK);
  } else {
    bits = q; // subnormal, caller guarantees e === -1074
  }
  if (sign) bits |= 1n << 63n;
  return fromBits(bits);
}

/** Number of bits needed to write a non negative BigInt. bitLength(0n) = 0. */
export function bitLength(n) {
  return n === 0n ? 0 : n.toString(2).length;
}

const POW10_CACHE = [1n];
/** 10^k as BigInt, memoised. */
export function pow10(k) {
  for (let i = POW10_CACHE.length; i <= k; i++) POW10_CACHE[i] = POW10_CACHE[i - 1] * 10n;
  return POW10_CACHE[k];
}

const POW5_CACHE = [1n];
/** 5^k as BigInt, memoised. */
export function pow5(k) {
  for (let i = POW5_CACHE.length; i <= k; i++) POW5_CACHE[i] = POW5_CACHE[i - 1] * 5n;
  return POW5_CACHE[k];
}

/**
 * Exact decimal expansion of a finite double. Every binary64 value is a
 * dyadic rational, so this always terminates (at most 767 significant digits).
 */
export function exactDecimal(x) {
  if (!Number.isFinite(x)) return String(x);
  if (x === 0) return Object.is(x, -0) ? '-0' : '0';
  const neg = x < 0;
  const { m, e } = decompose(Math.abs(x));
  let s;
  if (e >= 0) s = (m << BigInt(e)).toString();
  else {
    // m / 2^k == m * 5^k / 10^k
    const k = -e;
    const digits = (m * pow5(k)).toString().padStart(k + 1, '0');
    const intPart = digits.slice(0, digits.length - k);
    const frac = digits.slice(digits.length - k).replace(/0+$/, '');
    s = frac ? `${intPart}.${frac}` : intPart;
  }
  return neg ? '-' + s : s;
}
