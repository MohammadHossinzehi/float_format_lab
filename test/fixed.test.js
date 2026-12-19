import test from 'node:test';
import assert from 'node:assert/strict';
import { toFixed, toExponential, toPrecision } from '../src/index.js';
import { makeRng } from './rng.js';

test('well known rounding cases', () => {
  assert.equal(toFixed(1.005, 2), '1.00'); // 1.005 is really 1.00499999...
  assert.equal(toFixed(1.255, 2), (1.255).toFixed(2));
  assert.equal(toFixed(0.5, 0), '1');      // ties go to the larger n
  assert.equal(toFixed(2.5, 0), '3');
  assert.equal(toFixed(-2.5, 0), '-3');
  assert.equal(toFixed(1e21, 2), '1e+21');
  assert.equal(toFixed(0.000001, 7), '0.0000010');
  assert.equal(toFixed(-0, 2), '0.00');
  assert.equal(toFixed(0.1, 30), '0.100000000000000005551115123126');
  assert.equal(toPrecision(123.456, 4), '123.5');
  assert.equal(toPrecision(0.00000123, 2), '0.0000012');
  assert.equal(toPrecision(0.000000123, 2), '1.2e-7');
  assert.equal(toPrecision(123456, 2), '1.2e+5');
  assert.equal(toExponential(0, 3), '0.000e+0');
  assert.equal(toExponential(123456), '1.23456e+5');
  assert.equal(toExponential(9.995, 2), (9.995).toExponential(2));
});

test('special values and argument validation', () => {
  for (const f of [toFixed, toExponential, toPrecision]) {
    assert.equal(f(NaN, 2), 'NaN');
  }
  assert.equal(toExponential(-Infinity, 2), '-Infinity');
  assert.equal(toPrecision(Infinity, 3), 'Infinity');
  assert.throws(() => toFixed(1, 101), RangeError);
  assert.throws(() => toFixed(1, -1), RangeError);
  assert.throws(() => toPrecision(1, 0), RangeError);
  assert.throws(() => toExponential(1, 101), RangeError);
  assert.equal(toPrecision(1.5), '1.5');
});

test('toFixed matches the engine on 30k random values', () => {
  const rng = makeRng(1);
  for (let i = 0; i < 30_000; i++) {
    const x = rng.moderate(-10, 21);
    const f = i % 3 === 0 ? rng.int(0, 100) : rng.int(0, 20);
    assert.equal(toFixed(x, f), x.toFixed(f), `${x}.toFixed(${f})`);
  }
});

test('toExponential matches the engine on 30k random values', () => {
  const rng = makeRng(2);
  for (let i = 0; i < 30_000; i++) {
    const x = i % 2 ? rng.anyFinite() : rng.moderate();
    const f = i % 5 === 0 ? undefined : i % 3 === 0 ? rng.int(0, 100) : rng.int(0, 20);
    assert.equal(toExponential(x, f), x.toExponential(f), `${x}.toExponential(${f})`);
  }
});

test('toPrecision matches the engine on 30k random values', () => {
  const rng = makeRng(3);
  for (let i = 0; i < 30_000; i++) {
    const x = i % 2 ? rng.anyFinite() : rng.moderate();
    const p = i % 3 === 0 ? rng.int(1, 100) : rng.int(1, 21);
    assert.equal(toPrecision(x, p), x.toPrecision(p), `${x}.toPrecision(${p})`);
  }
});

test('exact decimal ties: k/8 values to fewer places', () => {
  // Multiples of 1/8 are exact in binary, so these are genuine ties.
  for (let k = -400; k <= 400; k++) {
    const x = k / 8;
    for (let f = 0; f <= 3; f++) assert.equal(toFixed(x, f), x.toFixed(f), `${x}.toFixed(${f})`);
    if (x !== 0) for (let p = 1; p <= 4; p++) assert.equal(toPrecision(x, p), x.toPrecision(p));
  }
});
