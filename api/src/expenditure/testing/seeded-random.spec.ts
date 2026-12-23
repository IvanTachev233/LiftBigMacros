import { createRandomStream } from './seeded-random';

function take(seed: number, name: string, count: number): number[] {
  const next = createRandomStream(seed, name);
  return Array.from({ length: count }, () => next());
}

describe('createRandomStream', () => {
  it('spreads evenly from 0 up to 1', () => {
    const tenths = new Array<number>(10).fill(0);
    for (const value of take(1, 'noise', 10_000)) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
      tenths[Math.floor(value * 10)] += 1;
    }
    for (const count of tenths) {
      expect(count).toBeGreaterThan(850);
      expect(count).toBeLessThan(1150);
    }
  });

  it('repeats for the same seed and name', () => {
    const values = take(7, 'noise', 50);
    expect(new Set(values).size).toBe(50);
    expect(take(7, 'noise', 50)).toEqual(values);
  });

  it('differs for another seed and for another name', () => {
    const values = take(7, 'noise', 50);
    expect(take(8, 'noise', 50)).not.toEqual(values);
    expect(take(7, 'intake', 50)).not.toEqual(values);
  });

  it.each([-1, 1.5, 2 ** 32, NaN])('rejects %p as a seed', (seed) => {
    expect(() => createRandomStream(seed, 'noise')).toThrow(RangeError);
  });
});
