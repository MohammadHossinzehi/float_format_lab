import test from 'node:test';
import assert from 'node:assert/strict';
import { ryuShortest, dragon4Shortest, toShortestString, fromBits } from '../src/index.js';
import { makeRng } from './rng.js';

const SPECIAL = [
  Number.MIN_VALUE, -Number.MIN_VALUE, Number.MAX_VALUE, 2 ** -1022, 2 ** -1022 - 2 ** -1074,
  Number.EPSILON, 1, 0.1, 0.2, 0.3, 1 / 3, 2 / 3, Math.PI, Math.E, 9007199254740991, 9007199254740992,
  1e21, 1e-7, 1e-6, 123e-20, 1e23, 5e-324, 2 ** 63, 2 ** 64, 1.5, 100, 1e300, 1.7976931348623155e308,
  fromBits(0x000fffffffffffffn), fromBits(0x0010000000000001n), fromBits(0x7fefffffffffffffn),
];

function check(x) {
  const r = ryuShortest(x);
  const d = dragon4Shortest(x);
  assert.deepEqual(r, d, `ryu vs dragon4 for ${x}`);
  assert.equal(toShortestString(x), String(x), `toString layout for ${x}`);
}

test('special values agree across Ryu, Dragon4 and the engine', () => {
  for (const x of SPECIAL) check(x);
});

test('zero, infinities and NaN in toShortestString', () => {
  assert.equal(toShortestString(0), '0');
  assert.equal(toShortestString(-0), '0');
  assert.equal(toShortestString(Infinity), 'Infinity');
  assert.equal(toShortestString(-Infinity), '-Infinity');
  assert.equal(toShortestString(NaN), 'NaN');
});

test('every power of two from 2^-1074 to 2^1023 (the asymmetric-gap case)', () => {
  for (let e = -1074; e <= 1023; e++) check(2 ** e);
});

test('powers of ten and their neighbours', () => {
  for (let k = -323; k <= 308; k++) {
    const x = Number(`1e${k}`);
    check(x);
    check(fromBits(BigInt.asUintN(64, (new BigUint64Array(new Float64Array([x]).buffer))[0] + 1n)));
  }
});

test('100k random bit patterns: Ryu == Dragon4 == engine, and round trip', () => {
  const rng = makeRng(20261219);
  for (let i = 0; i < 100_000; i++) {
    const x = rng.anyFinite();
    if (x === 0) continue;
    const s = toShortestString(x);
    assert.equal(s, String(x), `bits of ${x}`);
    assert.equal(Number(s), x);
    if (i % 10 === 0) assert.deepEqual(ryuShortest(x), dragon4Shortest(x));
  }
});

test('integers near 2^53 and small integers print without exponent', () => {
  for (let i = 1; i < 5000; i++) check(i);
  for (let i = -2000; i <= 2000; i++) check(2 ** 53 + i * 2);
});
