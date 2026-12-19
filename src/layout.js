// Turning a digit string plus a decimal point position into text.
//
// A "decimal" in this library is { digits, point } meaning 0.digits * 10^point,
// i.e. `point` is the position of the decimal point counted from the left of
// the digit string. This is the `n` of ECMAScript's Number::toString.

/**
 * Lay out digits exactly as ECMAScript Number::toString(10) does
 * (ECMA-262, section 6.1.6.1.20). `digits` must have no trailing zeros.
 */
export function ecmaLayout(neg, digits, point) {
  const k = digits.length;
  const n = point;
  let s;
  if (k <= n && n <= 21) s = digits + '0'.repeat(n - k);
  else if (0 < n && n <= 21) s = digits.slice(0, n) + '.' + digits.slice(n);
  else if (-6 < n && n <= 0) s = '0.' + '0'.repeat(-n) + digits;
  else {
    const e = n - 1;
    const exp = 'e' + (e < 0 ? '-' : '+') + Math.abs(e);
    s = k === 1 ? digits + exp : digits[0] + '.' + digits.slice(1) + exp;
  }
  return neg ? '-' + s : s;
}

/** Scientific notation with an explicit mantissa, e.g. 1.2345e-7. */
export function scientific(neg, digits, point) {
  const e = point - 1;
  const body = digits.length === 1 ? digits : digits[0] + '.' + digits.slice(1);
  return (neg ? '-' : '') + body + 'e' + (e < 0 ? '-' : '+') + Math.abs(e);
}

/** Strip trailing zeros from a digit string while keeping the value. */
export function trimDigits(digits) {
  const t = digits.replace(/0+$/, '');
  return t === '' ? '0' : t;
}
