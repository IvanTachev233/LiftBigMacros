import { DetailRow } from './detail-rows.component';

/**
 * How much a value has changed over the last days, for the rows below its
 * chart. Without those from before its first day. The days are in date order,
 * one after another.
 */
export function changesOf(
  days: readonly { date: string; value: number }[],
  text: (change: number) => string,
  unit: string,
): DetailRow[] {
  const now = days[days.length - 1];
  return [3, 7, 14, 30, 90]
    .filter((back) => back < days.length)
    .map((back) => ({
      name: `Last ${back} days`,
      value: text(now.value - days[days.length - 1 - back].value),
      unit,
    }));
}
