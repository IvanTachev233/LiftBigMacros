import { TrendDay } from '../../core/weigh-ins.service';
import { endDate, lengthOf, plannedKg, progressOf, trendOn } from './goal-progress';
import { setGoal } from './plan.testing';

describe('How a goal goes', () => {
  const trend = (...days: [string, number][]): TrendDay[] =>
    days.map(([date, trendWeightKg]) => ({
      date,
      trendWeightKg,
      scaleWeightKg: null,
    }));
  const TODAY = '2026-12-25';

  it('takes the first trend weight for a day before it', () => {
    const days = trend(['2026-12-10', 71], ['2026-12-11', 72]);
    expect(trendOn(days, '2026-12-01')).toBe(71);
    expect(trendOn(days, '2026-12-10')).toBe(71);
    expect(trendOn(days, TODAY)).toBe(72);
    expect(progressOf(setGoal(), [], TODAY)).toBeNull();
  });

  it('measures what is done from the start to the target', () => {
    const losing = progressOf(setGoal(), trend(['2026-12-01', 70], [TODAY, 68]), TODAY)!;
    expect(losing).toEqual(
      jasmine.objectContaining({
        percentDone: 40,
        leftKg: 3,
        days: 25,
        range: null,
      }),
    );
    expect(losing.kgPerWeek).toBeCloseTo(-0.56, 5);
    const gaining = setGoal({ kind: 'GAIN', targetWeightKg: 72 });
    expect(progressOf(gaining, trend(['2026-12-01', 70], [TODAY, 70.5]), TODAY)!.percentDone).toBe(25);
  });

  it('is never under 0%, and 100% only at the target as it is shown', () => {
    const at = (kg: number) => progressOf(setGoal(), trend(['2026-12-01', 70], [TODAY, kg]), TODAY)!;
    expect(at(71).percentDone).toBe(0);
    expect(at(65.06).percentDone).toBe(99);
    expect(at(65.04)).toEqual(jasmine.objectContaining({ percentDone: 100, leftKg: 0 }));
    expect(at(64).percentDone).toBe(100);
  });

  it('ends a past goal on its last day', () => {
    const goal = setGoal({ endsOn: '2026-12-10' });
    const days = trend(['2026-12-01', 70], ['2026-12-10', 69], [TODAY, 60]);
    expect(progressOf(goal, days, TODAY)).toEqual(jasmine.objectContaining({ endKg: 69, percentDone: 20, days: 10 }));
  });

  it('keeps a goal to maintain in a range of 0.7 kg to each side, both ends in it', () => {
    const at = (kg: number, targetWeightKg: number | null = 70) =>
      progressOf(
        setGoal({ kind: 'MAINTAIN', targetWeightKg, speedKgPerWeek: null }),
        trend(['2026-12-01', 71], [TODAY, kg]),
        TODAY,
      )!;
    expect(at(69.3).range).toBe('in');
    expect(at(70.7).range).toBe('in');
    expect(at(69.2).range).toBe('below');
    expect(at(70.8).range).toBe('above');
    expect(at(70).percentDone).toBeNull();
    // One from before a target was asked for
    expect(at(71.5, null)).toEqual(jasmine.objectContaining({ targetKg: 71, range: 'in' }));
  });

  it('plans a straight line as far as the target', () => {
    const progress = progressOf(setGoal(), trend(['2026-12-01', 70]), TODAY)!;
    expect(plannedKg(setGoal(), progress, '2026-12-15')).toBe(69);
    expect(plannedKg(setGoal(), progress, '2027-12-15')).toBe(65);
    const gain = setGoal({ kind: 'GAIN', targetWeightKg: 72 });
    const gaining = progressOf(gain, trend(['2026-12-01', 70]), TODAY)!;
    expect(plannedKg(gain, gaining, '2026-12-08')).toBe(70.5);
    expect(plannedKg(gain, gaining, '2027-12-08')).toBe(72);
    const maintain = setGoal({
      kind: 'MAINTAIN',
      targetWeightKg: 69,
      speedKgPerWeek: null,
    });
    expect(plannedKg(maintain, progress, '2026-12-08')).toBe(progress.targetKg);
  });

  it('says how long and until when', () => {
    expect(endDate(TODAY, 2, 0.25)).toBe('2027-02-19');
    expect(lengthOf(1)).toEqual({ count: 1, unit: 'day' });
    expect(lengthOf(13)).toEqual({ count: 13, unit: 'days' });
    expect(lengthOf(14)).toEqual({ count: 2, unit: 'weeks' });
    expect(lengthOf(63)).toEqual({ count: 9, unit: 'weeks' });
  });
});
