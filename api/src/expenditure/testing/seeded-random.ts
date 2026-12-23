/** Returns the next number of a stream, from 0 up to but not including 1. */
export type RandomStream = () => number;

/**
 * A repeatable stream of random numbers (the mulberry32 generator). Streams
 * with different names are independent, so drawing from one never changes
 * another. Only integer arithmetic, so every machine gives the same numbers.
 */
export function createRandomStream(seed: number, name: string): RandomStream {
  if (!Number.isInteger(seed) || seed < 0 || seed >= 2 ** 32) {
    throw new RangeError(`A seed is a whole number below 2^32, not ${seed}`);
  }

  // Mix the name into the seed (FNV-1a) to get this stream's starting state.
  let state = seed;
  for (let i = 0; i < name.length; i++) {
    state = Math.imul(state ^ name.charCodeAt(i), 0x01000193);
  }

  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}
