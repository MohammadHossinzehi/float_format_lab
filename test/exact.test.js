import test from 'node:test';
import assert from 'node:assert/strict';
import { exactDecimal, toBits, fromBits, decompose } from '../src/index.js';
import { makeRng } from './rng.js';

test('exact decimal expansions', () => {
  assert.equal(exactDecimal(0.1), '0.1000000000000000055511151231257827021181583404541015625');
  assert.equal(exactDecimal(-0.5), '-0.5');
  assert.equal(exactDecimal(2 ** 70), '1180591620717411303424');
  assert.equal(exactDecimal(-0), '-0');
  assert.equal(exactDecimal(Infinity), 'Infinity');
  const tiny = exactDecimal(Number.MIN_VALUE);
  assert.ok(tiny.startsWith('0.' + '0'.repeat(323) + '494065645841246544'));
  assert.ok(tiny.endsWith('625'));
});

test('the longest expansion has 767 significant digits', () => {
  const x = fromBits(0x000fffffffffffffn); // largest subnormal
  const sig = exactDecimal(x).replace(/^0\.0*/, '');
  assert.equal(sig.length, 767);
});

test('bit plumbing round trips', () => {
  const rng = makeRng(5);
  for (let i = 0; i < 10_000; i++) {
    const x = rng.anyFinite();
    assert.ok(Object.is(fromBits(toBits(x)), x));
    if (x !== 0) {
      const { m, e } = decompose(Math.abs(x));
      assert.equal(Number(m) * 2 ** e, Math.abs(x));
      assert.equal(Number(exactDecimal(x)), x);
    }
  }
});
