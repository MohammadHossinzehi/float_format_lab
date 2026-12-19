#!/usr/bin/env node
// floatlab: inspect how a double is stored, printed and parsed.
//
//   floatlab show 0.1            exact value, bits, shortest digits, neighbours
//   floatlab parse 2.2250738585072011e-308   which parsing tier answered
//   floatlab fixed 1.005 2       toFixed / toPrecision / toExponential
import {
  parseDouble, toShortestString, exactDecimal, toBits, fromBits, ryuShortest,
  toFixed, toPrecision, toExponential,
} from '../src/index.js';

const [cmd, arg, extra] = process.argv.slice(2);

function usage() {
  console.log(`usage:
  floatlab show <number>          exact decimal value, bit fields and neighbours
  floatlab parse <decimal>        parse with tier statistics, compare to Number()
  floatlab fixed <number> <digits> exact toFixed, toPrecision and toExponential`);
  process.exit(cmd ? 1 : 0);
}

function fieldsOf(x) {
  const b = toBits(x).toString(2).padStart(64, '0');
  return `${b[0]} ${b.slice(1, 12)} ${b.slice(12)}`;
}

if (!cmd || !arg) usage();
else if (cmd === 'show') {
  const x = parseDouble(arg);
  const bits = toBits(x);
  console.log(`input        ${arg}`);
  console.log(`shortest     ${toShortestString(x)}`);
  console.log(`exact        ${exactDecimal(x)}`);
  console.log(`bits         ${fieldsOf(x)}`);
  console.log(`hex          0x${bits.toString(16).padStart(16, '0')}`);
  if (Number.isFinite(x) && x !== 0) {
    const r = ryuShortest(x);
    console.log(`ryu digits   ${r.digits} x 10^${r.point - r.digits.length}`);
    console.log(`next down    ${toShortestString(fromBits(bits - 1n))}`);
    console.log(`next up      ${toShortestString(fromBits(bits + 1n))}`);
  }
} else if (cmd === 'parse') {
  const stats = {};
  const x = parseDouble(arg, { stats });
  console.log(`result       ${toShortestString(x)}`);
  console.log(`tier         ${Object.keys(stats).join(', ') || 'trivial (zero, infinity, NaN)'}`);
  console.log(`Number()     ${Object.is(Number(arg), x) ? 'agrees' : 'DISAGREES: ' + Number(arg)}`);
} else if (cmd === 'fixed') {
  const x = parseDouble(arg);
  const d = Number(extra ?? 2);
  console.log(`toFixed(${d})        ${toFixed(x, d)}`);
  if (d >= 1) console.log(`toPrecision(${d})    ${toPrecision(x, d)}`);
  console.log(`toExponential(${d})  ${toExponential(x, d)}`);
  console.log(`exact value       ${exactDecimal(x)}`);
} else usage();
