/** A function returning a number in [0, 1). Passed around instead of Math.random so runs are repeatable. */
export type Rand = () => number;

/**
 * mulberry32: a tiny, fast seeded PRNG. The same seed always gives the same sequence,
 * which makes tests deterministic and demos repeatable. Not for cryptography.
 */
export function mulberry32(seed: number): Rand {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
