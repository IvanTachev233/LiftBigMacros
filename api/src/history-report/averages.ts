export interface Average {
  readonly count: number;
  /** With the sign kept, so that too high and too low cancel. */
  readonly mean: number;
  /** The mean distance from 0, whichever the direction. */
  readonly meanAbsolute: number;
}

/** `null` when there is nothing to average. */
export function averageOf(values: readonly number[]): Average | null {
  const count = values.length;
  if (count === 0) {
    return null;
  }
  const sum = (numbers: readonly number[]) =>
    numbers.reduce((total, value) => total + value, 0);
  return {
    count,
    mean: sum(values) / count,
    meanAbsolute: sum(values.map(Math.abs)) / count,
  };
}
