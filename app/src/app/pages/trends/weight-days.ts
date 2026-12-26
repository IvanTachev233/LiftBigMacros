import { TrendDay, WeighIn } from '../../core/weigh-ins.service';
import { ChartRange, daysInRange } from './chart-range';
import { WeightDay } from './weight-chart.component';

/** Trend and scale weight of the days of a range; null before the first weigh-in */
export function weightDays(range: ChartRange, trend: readonly TrendDay[], weighIns: readonly WeighIn[]) {
  const shown = daysInRange(range, trend);
  if (!shown) return null;
  const scaleKg = new Map(weighIns.map(({ date, weightKg }) => [date, weightKg]));
  const days = shown.days.map(
    ({ date, trendWeightKg }): WeightDay => ({ date, trendKg: trendWeightKg, scaleKg: scaleKg.get(date) ?? null }),
  );
  return { ...shown, days };
}
