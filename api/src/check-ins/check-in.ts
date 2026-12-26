import { datesIn } from '../common/series-range';
import type {
  DayIntake,
  ExpenditureRow,
} from '../expenditure-series/expenditure-series';
import { addDays, daysBetween, type CalendarDate } from '../expenditure/day';
import { EstimateState } from '../expenditure/estimate-state';
import type { Sex } from '../expenditure/starting-expenditure';
import { roundTo } from '../foods/nutrition';
import {
  GoalKind,
  plannedKgPerWeek,
  targetsFor,
  warningsFor,
  type GoalWarning,
  type TargetGoal,
  type Targets,
  type WarningLine,
} from '../goals/targets';
import { KG_PLACES } from '../weigh-ins/weigh-in.dto';

const DAYS_A_WEEK = 7;
// Any Monday; no date the API takes is before it
const A_MONDAY: CalendarDate = '1900-01-01';
// With fewer there is no suggestion (Q21)
const MIN_USABLE_DAYS = 4;

/** What a day of the week counts as; only a logged one is usable */
export enum DayState {
  LOGGED = 'LOGGED',
  PARTLY_LOGGED = 'PARTLY_LOGGED',
  /** Also a day that comes to 0 kcal, as in the calculations */
  EMPTY = 'EMPTY',
}

export enum NoSuggestionReason {
  FEW_USABLE_DAYS = 'FEW_USABLE_DAYS',
  ON_PAUSE = 'ON_PAUSE',
  /** Expenditure has fallen so far that the goal's speed leaves none */
  NO_CALORIES_LEFT = 'NO_CALORIES_LEFT',
}

/** Monday to Sunday, both included */
export interface Week {
  from: CalendarDate;
  to: CalendarDate;
}

export interface CheckInGoal extends TargetGoal {
  readonly startsOn: CalendarDate;
  readonly targetWeightKg: number | null;
  readonly acceptedLines: readonly WarningLine[];
}

export interface CheckInFacts {
  /** The user's */
  readonly today: CalendarDate;
  /** Up to today, the earliest first, and at least one by the week's end */
  readonly goals: readonly CheckInGoal[];
  readonly targets: readonly { startsOn: CalendarDate; kcal: number }[];
  /** The usable days of the week */
  readonly usableIntake: readonly DayIntake[];
  /** The days of the week marked so, by the user or by an import */
  readonly partlyLogged: ReadonlySet<CalendarDate>;
  /** From the day before the week up to today, as far as there are any */
  readonly estimates: readonly ExpenditureRow[];
  readonly sex: Sex;
}

export interface Suggestion {
  /** The goal's own, or to maintain once the target weight is reached */
  kind: GoalKind;
  targets: Targets;
  /** Only the lines not accepted before (Q23) */
  warnings: GoalWarning[];
}

export interface CheckInView {
  weekStartsOn: CalendarDate;
  weekEndsOn: CalendarDate;
  days: { date: CalendarDate; state: DayState }[];
  usableDays: number;
  /** Not rounded, as the expenditure isn't */
  progress: {
    /** Monday, or the day of the user's first goal when that is later */
    from: CalendarDate;
    /** Over the days from then on; `null` without a trend weight before them */
    trendChangeKg: number | null;
    plannedChangeKg: number;
    /** Both over the usable days from then on; `null` without one */
    averageIntakeKcal: number | null;
    averageTargetKcal: number | null;
    /** Today's; `null` when every weigh-in was deleted */
    expenditure: ExpenditureRow | null;
  };
  suggestion: Suggestion | null;
  /** All that stands in the way of a suggestion; empty when there is one */
  noSuggestion: { reason: NoSuggestionReason; message: string }[];
}

/** The last whole week before a day. A Sunday's own week isn't over yet */
export function weekBefore(today: CalendarDate): Week {
  const sinceMonday = daysBetween(A_MONDAY, today) % DAYS_A_WEEK;
  const to = addDays(today, -sinceMonday - 1);
  return { from: addDays(to, 1 - DAYS_A_WEEK), to };
}

/**
 * The check-in of docs/spec.md, "Weekly check-in", for the week before today.
 * The week is judged by the goals and targets its days had; the suggestion goes
 * by today's goal, expenditure and trend weight (draft — Ivan to confirm).
 */
export function checkInOf(facts: CheckInFacts): CheckInView {
  const week = weekBefore(facts.today);
  const usable = new Set(facts.usableIntake.map(({ date }) => date));
  const today = facts.estimates.find(({ date }) => date === facts.today);
  return {
    weekStartsOn: week.from,
    weekEndsOn: week.to,
    days: datesIn(week).map((date) => ({
      date,
      state: usable.has(date)
        ? DayState.LOGGED
        : facts.partlyLogged.has(date)
          ? DayState.PARTLY_LOGGED
          : DayState.EMPTY,
    })),
    usableDays: usable.size,
    progress: { ...progressOf(facts, week), expenditure: today ?? null },
    ...suggestionOf(facts, usable.size, today),
  };
}

// Counted from the first goal, so that what happened and what was planned are
// about the same days (draft — Ivan to confirm)
function progressOf(
  { goals, targets, usableIntake, estimates }: CheckInFacts,
  week: Week,
): Omit<CheckInView['progress'], 'expenditure'> {
  const from = goals[0].startsOn > week.from ? goals[0].startsOn : week.from;
  const trendOn = (date: CalendarDate) =>
    estimates.find((row) => row.date === date)?.trendWeightKg ?? null;
  const before = trendOn(addDays(from, -1));
  const after = trendOn(week.to);
  const planned = datesIn({ from, to: week.to }).map((date) => {
    const goal = heldOn(goals, date);
    return goal ? plannedKgPerWeek(goal) : 0;
  });
  const eaten = usableIntake.filter(({ date }) => date >= from);
  return {
    from,
    trendChangeKg: before === null || after === null ? null : after - before,
    plannedChangeKg: sum(planned) / DAYS_A_WEEK,
    averageIntakeKcal: average(eaten.map(({ kcal }) => kcal)),
    averageTargetKcal: average(
      eaten
        .map(({ date }) => heldOn(targets, date)?.kcal)
        .filter((kcal) => kcal !== undefined),
    ),
  };
}

function suggestionOf(
  { today: date, goals, sex }: CheckInFacts,
  usableDays: number,
  today: ExpenditureRow | undefined,
): Pick<CheckInView, 'suggestion' | 'noSuggestion'> {
  const noSuggestion: CheckInView['noSuggestion'] = [];
  // The messages: draft — Ivan to confirm
  if (usableDays < MIN_USABLE_DAYS) {
    noSuggestion.push({
      reason: NoSuggestionReason.FEW_USABLE_DAYS,
      message: `A suggestion needs at least ${MIN_USABLE_DAYS} usable days in the week, and this one has ${usableDays}`,
    });
  }
  const trendWeightKg = today?.trendWeightKg ?? null;
  // Without a weigh-in there is no estimate, and too few weigh-ins are what
  // puts one on pause
  const paused =
    !today || trendWeightKg === null || today.state === EstimateState.ON_PAUSE;
  if (paused) {
    noSuggestion.push({
      reason: NoSuggestionReason.ON_PAUSE,
      message: 'Your estimate is on pause and waits for more data',
    });
  }
  if (paused || noSuggestion.length > 0) {
    return { suggestion: null, noSuggestion };
  }

  const goal = heldOn(goals, date)!;
  const next = reached(goal, trendWeightKg) ? maintaining(goal) : goal;
  const basis = {
    expenditureKcal: today.estimateKcal,
    trendWeightKg,
    sex,
  };
  const targets = targetsFor(next, basis);
  if (targets.kcal <= 0) {
    return {
      suggestion: null,
      noSuggestion: [
        {
          reason: NoSuggestionReason.NO_CALORIES_LEFT,
          message:
            "Your goal's speed leaves no calories to eat; choose a lower one",
        },
      ],
    };
  }
  return {
    suggestion: {
      kind: next.kind,
      targets,
      warnings: warningsFor(next, targets.kcal, basis).filter(
        ({ line }) => !goal.acceptedLines.includes(line),
      ),
    },
    noSuggestion,
  };
}

// By the trend weight as it is shown, to one decimal place: someone who reads
// their target weight on the screen has reached it (draft — Ivan to confirm)
function reached(
  { kind, targetWeightKg }: CheckInGoal,
  trendWeightKg: number,
): boolean {
  if (kind === GoalKind.MAINTAIN || targetWeightKg === null) return false;
  const shownKg = roundTo(trendWeightKg, KG_PLACES);
  return kind === GoalKind.GAIN
    ? shownKg >= targetWeightKg
    : shownKg <= targetWeightKg;
}

/** The same goal without a change of weight; the target weight and the macro style stay */
export const maintaining = <Goal extends CheckInGoal>(goal: Goal): Goal => ({
  ...goal,
  kind: GoalKind.MAINTAIN,
  speedKgPerWeek: null,
});

/** The last to start by then; they come with the earliest first */
export const heldOn = <Row extends { readonly startsOn: CalendarDate }>(
  rows: readonly Row[],
  date: CalendarDate,
): Row | undefined => rows.findLast(({ startsOn }) => startsOn <= date);

const sum = (values: readonly number[]) =>
  values.reduce((total, value) => total + value, 0);

const average = (values: readonly number[]) =>
  values.length === 0 ? null : sum(values) / values.length;
