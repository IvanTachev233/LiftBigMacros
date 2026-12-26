import { CheckIn } from '../../core/check-ins.service';
import { addDays } from '../log/days';

export const WEEK_START = '2026-12-14';

/** Of 14 to 20 December, every day logged, with a suggestion a little below `fakeGoal()` unless told otherwise */
export function fakeCheckIn(checkIn: Partial<CheckIn> = {}): CheckIn {
  const days =
    checkIn.days ?? [0, 1, 2, 3, 4, 5, 6].map((i) => ({ date: addDays(WEEK_START, i), state: 'LOGGED' as const }));
  return {
    weekStartsOn: WEEK_START,
    weekEndsOn: '2026-12-20',
    days,
    usableDays: days.filter(({ state }) => state === 'LOGGED').length,
    progress: {
      from: WEEK_START,
      trendChangeKg: -0.2,
      plannedChangeKg: -0.25,
      averageIntakeKcal: 2390.4,
      averageTargetKcal: 2400,
      expenditure: { estimateKcal: 2640.2, state: 'CONFIDENT' },
    },
    suggestion: {
      kind: 'LOSE',
      targets: { kcal: 2375, proteinG: 175, fatG: 65, carbsG: 275 },
      warnings: [],
    },
    noSuggestion: [],
    ...checkIn,
  };
}
