// Small deterministic PRNG so failures are reproducible from the seed.
import { fromBits } from '../src/bits.js';

export function makeRng(seed = 0x9e3779b9) {
  let a = seed >>> 0;
  const u32 = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
  const int = (lo, hi) => lo + Math.floor((u32() / 2 ** 32) * (hi - lo + 1));
  /** A uniformly random finite double over all bit patterns. */
  const anyFinite = () => {
    for (;;) {
      const x = fromBits((BigInt(u32()) << 32n) | BigInt(u32()));
      if (Number.isFinite(x)) return x;
    }
  };
  /** A double of moderate magnitude, which is where formatting gets used. */
  const moderate = (lo = -12, hi = 22) => {
    const m = u32() / 2 ** 32 + u32() / 2 ** 64;
    return (u32() & 1 ? -1 : 1) * m * 10 ** int(lo, hi);
  };
  const digits = (n) => { let s = String(int(1, 9)); for (let i = 1; i < n; i++) s += int(0, 9); return s; };
  return { u32, int, anyFinite, moderate, digits };
}
