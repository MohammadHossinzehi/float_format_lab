import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseDouble, eiselLemire, exactToDouble, clingerFastPath, toShortestString, decompose, exactDecimal,
} from '../src/index.js';
import { makeRng } from './rng.js';

const same = (a, b, msg) => assert.ok(Object.is(a, b), `${msg}: got ${a}, want ${b}`);

test('syntax: signs, whitespace, specials and junk', () => {
  same(parseDouble('  -12.5e3 '), -12500, 'ws');
  same(parseDouble('-0'), -0, 'neg zero');
  same(parseDouble('+.5'), 0.5, 'leading point');
  same(parseDouble('5.'), 5, 'trailing point');
  same(parseDouble('1E+2'), 100, 'upper E');
  same(parseDouble('-Infinity'), -Infinity, 'inf');
  same(parseDouble(''), 0, 'empty');
  same(parseDouble('0e999999999999999999'), 0, 'zero with huge exponent');
  same(parseDouble('1e999999999999999999'), Infinity, 'huge exponent');
  same(parseDouble('1e-999999999999999999'), 0, 'tiny exponent');
  for (const bad of ['.', 'e5', '1e', '1.2.3', '--1', '0x10', 'abc', '1 2']) {
    assert.ok(Number.isNaN(parseDouble(bad)), bad);
  }
});

test('notoriously hard inputs', () => {
  const cases = [
    '2.2250738585072011e-308', '2.2250738585072012e-308', '4.9e-324', '2.4703282292062327e-324',
    '2.4703282292062328e-324', '1.7976931348623157e308', '1.7976931348623158e308', '1.7976931348623159e308',
    '9007199254740993', '9007199254740993.0000000000000000001', '0.1', '1e23', '8.98846567431158e307',
    '7.2057594037927933e16', '2.2250738585072014e-308', '1448997445238699', '1e-325', '5e-324',
    '3.141592653589793238462643383279502884197169399375105820974944592307816406286',
    '1' + '0'.repeat(400) + 'e-400', '0.' + '0'.repeat(330) + '1e330',
  ];
  for (const s of cases) same(parseDouble(s), Number(s), s);
});

test('shortest strings of 50k random doubles parse back exactly', () => {
  const rng = makeRng(7);
  for (let i = 0; i < 50_000; i++) {
    const x = rng.anyFinite();
    same(parseDouble(toShortestString(x)), x, String(x));
    if (i % 100 === 0) same(parseDouble(exactDecimal(x)), x, 'exact ' + x);
  }
});

test('50k random decimal strings agree with Number()', () => {
  const rng = makeRng(8);
  for (let i = 0; i < 50_000; i++) {
    const nd = i % 4 === 0 ? rng.int(17, 60) : rng.int(1, 19);
    const s = `${rng.digits(nd)}e${rng.int(-345, 315)}`;
    same(parseDouble(s), Number(s), s);
  }
});

test('exact midpoints between neighbouring doubles round to even', () => {
  const rng = makeRng(9);
  for (let i = 0; i < 3000; i++) {
    const x = Math.abs(rng.anyFinite());
    if (x === 0 || x === Number.MAX_VALUE) continue;
    const { m, e } = decompose(x);
    // midpoint (2m+1) * 2^(e-1) written out exactly in decimal
    const k = 1 - e;
    let s;
    if (k <= 0) s = ((2n * m + 1n) << BigInt(-k)).toString();
    else s = `${(2n * m + 1n) * 5n ** BigInt(k)}e-${k}`;
    same(parseDouble(s), Number(s), 'midpoint ' + s.slice(0, 30));
    // a hair above and below the midpoint
    for (const t of [s.replace(/e/, '1e'), s.replace(/(\d)(e|$)/, (_, d, r) => `${d}0000000000000000000001${r}`)]) {
      same(parseDouble(t), Number(t), 'near midpoint');
    }
  }
});

test('Eisel Lemire equals the exact big rational reference', () => {
  const rng = makeRng(10);
  for (let i = 0; i < 40_000; i++) {
    const w = BigInt(rng.digits(rng.int(1, 19)));
    const q = rng.int(-342, 308);
    same(eiselLemire(w, q), exactToDouble(w, q), `${w}e${q}`);
  }
});

test('Clinger fast path is exact where it applies', () => {
  const rng = makeRng(11);
  let used = 0;
  for (let i = 0; i < 20_000; i++) {
    const w = BigInt(rng.digits(rng.int(1, 16)));
    const q = rng.int(-22, 37);
    const r = clingerFastPath(w, q);
    if (r === undefined) continue;
    used++;
    same(r, exactToDouble(w, q), `${w}e${q}`);
  }
  assert.ok(used > 10_000);
});

test('tier statistics are reported', () => {
  const stats = {};
  parseDouble('1.5', { stats });
  parseDouble('1.2345678901234567e-200', { stats });
  parseDouble('1.' + '0'.repeat(30) + '1', { stats });
  parseDouble('9007199254740993', { stats });
  assert.deepEqual(Object.keys(stats).sort(), ['clinger', 'eiselLemire', 'truncated']);
  const s2 = {};
  parseDouble('9007199254740993.00000000000000000000000001', { stats: s2 });
  assert.equal(s2.exact, 1);
});
