# float_format_lab

Correctly rounded conversion between IEEE 754 doubles and decimal text, written from first principles in zero dependency JavaScript.

`0.1 + 0.2` printing as `0.30000000000000004` is the most famous floating point surprise, but the hard engineering problem sits one level below it: given a double, what is the *shortest* decimal string that reads back as exactly the same double? And given an arbitrary decimal string, which double is *nearest* to it, with ties broken to even? Every JSON serializer, database driver, CSV exporter and language runtime has to answer both questions billions of times a day, and getting either one wrong by a single bit silently corrupts data.

This repository implements the algorithms real runtimes use, each one independently, so they can be checked against each other and against the JavaScript engine itself:

**Double to string**

* **Ryu** (Ulf Adams, PLDI 2018) for shortest round trip output, the algorithm behind modern `printf("%g")` replacements and many JSON libraries. Tables of 125 bit powers of five are derived at load time from their definitions rather than pasted in.
* **Dragon4** (Steele and White 1990, as reformulated by Burger and Dybvig 1996), the classic exact BigInt algorithm. It is slow but transparently correct, which makes it the reference oracle for Ryu.
* **Exact `toFixed`, `toPrecision` and `toExponential`** that follow ECMA 262 to the letter: they round the *true binary value* half up, which is why `(1.005).toFixed(2)` is `"1.00"`.
* **`exactDecimal`**, which prints the full, finite decimal expansion of any double (up to 767 significant digits).

**String to double**

* **Clinger's fast path** (1990), including the "disguised" variant that shifts part of a large power of ten into the significand.
* **Eisel Lemire** (Lemire 2021, "Number Parsing at a Gigabyte per Second"), the algorithm in Go, Rust, C# and C++17's `from_chars`: a 64 by 128 bit multiply against a truncated power of five, with the exact halfway detection for small exponents.
* **An exact big rational fallback** for inputs longer than 19 significant digits whose truncation is genuinely ambiguous, such as `9007199254740993.00000000000000000000000001`.

## Quick start

Requires Node.js 18 or newer. There is nothing to install.

```bash
git clone https://github.com/MohammadHossinzehi/float_format_lab.git
cd float_format_lab
npm test            # 23 test groups, several hundred thousand checked conversions
npm run bench       # relative cost of each algorithm
node bin/floatlab.js show 0.1
```

```text
input        0.1
shortest     0.1
exact        0.1000000000000000055511151231257827021181583404541015625
bits         0 01111111011 1001100110011001100110011001100110011001100110011010
hex          0x3fb999999999999a
ryu digits   1 x 10^-1
next down    0.09999999999999999
next up      0.10000000000000002
```

Two more CLI modes:

```bash
node bin/floatlab.js parse 2.2250738585072011e-308   # which tier answered, and agreement with Number()
node bin/floatlab.js fixed 1.005 2                   # exact toFixed / toPrecision / toExponential
```

## Library API

```js
import {
  ryuShortest, dragon4Shortest, toShortestString,
  toFixed, toPrecision, toExponential, exactDecimal,
  parseDouble, eiselLemire, clingerFastPath, exactToDouble,
} from './src/index.js';

ryuShortest(0.3);            // { digits: '3', point: 0 }  meaning 0.3 x 10^0
toShortestString(1e21);      // '1e+21'  (identical to String(x) for every double)
toFixed(2.5, 0);             // '3'      (spec says ties take the larger n)
toPrecision(0.000000123, 2); // '1.2e-7'
exactDecimal(0.1);           // '0.1000000000000000055511151231257827021181583404541015625'

parseDouble('1.7976931348623159e308');      // Infinity (just past the rounding boundary)
const stats = {};
parseDouble('3.14159', { stats });          // stats -> { clinger: 1 }
eiselLemire(12345678901234567890n, -300);   // nearest double to 12345678901234567890e-300
```

`parseDouble` accepts optional whitespace, a sign, digits with an optional point, an optional exponent, and `Infinity`. Anything else returns `NaN`, and the empty string returns `0`, mirroring `Number()`. Hexadecimal and other radixes are intentionally out of scope.

## How it is organised

```text
src/bits.js      IEEE 754 field extraction and assembly, exact decimal expansion
src/ryu.js       Ryu shortest digits (BigInt in place of 64 bit limbs)
src/dragon4.js   Burger and Dybvig free format digit generation
src/layout.js    ECMAScript Number::toString layout rules (fixed vs exponent form)
src/fixed.js     toFixed, toPrecision, toExponential, toShortestString
src/parse.js     scanner, Clinger fast path, Eisel Lemire, exact fallback, parseDouble
bin/floatlab.js  command line inspector
bench/bench.js   throughput comparison
test/            node:test suites with a seeded PRNG
```

Every digit generator returns the same tiny shape, `{ digits, point }` meaning `0.digits x 10^point`, and a separate layout module turns that into text. Keeping "which digits" apart from "how they are written" is what makes it possible to compare Ryu and Dragon4 digit for digit, and to reuse Ryu inside `toExponential()` when no precision is given.

## Testing strategy

Correctness here is binary: a conversion is either bit exact or it is a bug. So the test suite leans on *oracles* rather than hand written expectations:

* **Three way agreement for shortest output.** Ryu, Dragon4 and the engine's `String(x)` must agree on 100,000 uniformly random bit patterns, on every power of two from `2^-1074` to `2^1023` (where the gap below the value is half the gap above it), on every power of ten with its upward neighbour, and on the classic boundary values (largest subnormal, smallest normal, `MAX_VALUE`).
* **Spec exact fixed formatting.** `toFixed`, `toPrecision` and `toExponential` are compared with the engine on 90,000 random cases including precisions up to 100, plus exhaustive genuine ties (multiples of 1/8, which are exact in binary).
* **Parsing against the reference.** Eisel Lemire is checked against the exact rational reference on 40,000 random significand and exponent pairs across its whole range; Clinger's fast path is checked wherever it applies; `parseDouble` is compared with `Number()` on 50,000 random strings of 1 to 60 digits.
* **Exact midpoints.** For thousands of random doubles the test writes out the exact decimal midpoint to the next double (often hundreds of digits) and nudges it a hair above, so round half to even and the long input fallback are both exercised.
* **Round trips.** The shortest string of every random double, and its full exact expansion, must parse back to the identical bit pattern.

The PRNG is seeded, so any failure reproduces exactly.

## Design decisions

* **BigInt instead of 64 bit limb tricks.** The C implementations of Ryu and Eisel Lemire spend most of their lines emulating 128 bit multiplies. BigInt makes the mathematics readable and keeps the algorithms line for line comparable with the papers. The cost is speed: on Node 22 Ryu takes about 1.2 µs per value against about 0.18 µs for V8's native C++, and Dragon4 is roughly four times slower than Ryu, which is exactly the relative ordering the literature reports.
* **Tables derived, not pasted.** Both Ryu's 125 bit tables and Eisel Lemire's 128 bit tables are computed at module load from their defining formulas (for example `floor(2^(bits(5^q) + 124) / 5^q) + 1`). A transcription error in a table of 650 numbers is the classic way these implementations go wrong; generating them removes that risk and documents where the numbers come from.
* **Tiered parsing with honest statistics.** `parseDouble({ stats })` reports which tier answered, which makes it easy to see that almost all real world inputs never leave the fast paths, and that the exact fallback only runs for long, genuinely ambiguous inputs.
* **The spec, not folklore, for fixed formatting.** Banker's rounding is a common assumption, but ECMA 262 says "if there are two such n, pick the larger n". The tie tests pin that behaviour down.

## References

* Ulf Adams, *Ryū: Fast Float to String Conversion*, PLDI 2018.
* Guy Steele and Jon White, *How to Print Floating Point Numbers Accurately*, PLDI 1990.
* Robert Burger and Kent Dybvig, *Printing Floating Point Numbers Quickly and Accurately*, PLDI 1996.
* William Clinger, *How to Read Floating Point Numbers Accurately*, PLDI 1990.
* Daniel Lemire, *Number Parsing at a Gigabyte per Second*, Software: Practice and Experience, 2021.
* Noble Mushtak and Daniel Lemire, *Fast Number Parsing Without Fallback*, 2023.
* ECMA 262, sections on Number::toString and Number.prototype.toFixed / toPrecision / toExponential.

## License

MIT
