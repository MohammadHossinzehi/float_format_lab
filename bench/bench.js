// Rough throughput comparison. The engine's native conversions are written in
// C++ with 64 bit limbs; this library uses BigInt for clarity, so the point of
// the numbers is the *relative* cost of each algorithm, not to beat V8.
import { ryuShortest, dragon4Shortest, toFixed, parseDouble } from '../src/index.js';
import { fromBits } from '../src/bits.js';

let seed = 42;
const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32);
const N = 20_000;
const values = [];
while (values.length < N) {
  const x = fromBits((BigInt(Math.floor(rnd() * 2 ** 32)) << 32n) | BigInt(Math.floor(rnd() * 2 ** 32)));
  if (Number.isFinite(x) && x !== 0) values.push(x);
}
const strings = values.map(String);
const longStrings = values.map((x) => x.toPrecision(40));

function bench(name, fn, inputs) {
  for (let i = 0; i < 1000; i++) fn(inputs[i]); // warm up
  const t0 = process.hrtime.bigint();
  for (const v of inputs) fn(v);
  const ns = Number(process.hrtime.bigint() - t0) / inputs.length;
  console.log(`${name.padEnd(34)} ${ns.toFixed(0).padStart(8)} ns/op`);
}

bench('native String(x)', String, values);
bench('ryuShortest', ryuShortest, values);
bench('dragon4Shortest', dragon4Shortest, values);
bench('native x.toFixed(10) (|x|<1e21)', (x) => (x % 1e6).toFixed(10), values);
bench('toFixed(x, 10)    (|x|<1e21)', (x) => toFixed(x % 1e6, 10), values);
bench('native Number(s)  shortest', Number, strings);
bench('parseDouble(s)    shortest', parseDouble, strings);
bench('native Number(s)  40 digits', Number, longStrings);
bench('parseDouble(s)    40 digits', parseDouble, longStrings);
