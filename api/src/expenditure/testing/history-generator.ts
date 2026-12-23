import { addDays, KCAL_PER_KG, type CalendarDate, type DayInput } from '../day';
import { createRandomStream, type RandomStream } from './seeded-random';

/** Day indexes count from 0, the start date. Ranges include their last day. */

export type ExpenditureSeries =
  | { readonly kind: 'constant'; readonly kcal: number }
  | {
      readonly kind: 'step';
      readonly fromKcal: number;
      readonly toKcal: number;
      /** The first day at `toKcal`: 1 or later, so a day comes before it. */
      readonly stepDay: number;
    }
  | { readonly kind: 'series'; readonly kcal: readonly number[] };

export type IntakeSeries =
  | {
      readonly kind: 'constant';
      readonly kcal: number;
      /** Each day differs from the plan by up to this much, either way. */
      readonly variationKcal?: number;
    }
  | {
      /** That day's true expenditure plus a surplus; negative for a deficit. */
      readonly kind: 'balance';
      readonly surplusKcal: number;
      readonly variationKcal?: number;
    }
  | { readonly kind: 'series'; readonly kcal: readonly number[] };

/** Water gained or lost: moves scale weight and leaves true weight alone. */
export interface WaterEvent {
  readonly startDay: number;
  /** Days taken to reach the full offset in equal steps, counting `startDay`. */
  readonly buildDays: number;
  /** Negative for a drop. */
  readonly offsetKg: number;
  /**
   * The last day with the offset. Left out, it stays to the end. Either way
   * the event lasts at least `buildDays`, so it reaches its full offset.
   */
  readonly lastDay?: number;
}

export type Removal =
  | { readonly kind: 'days'; readonly days: readonly number[] }
  | {
      readonly kind: 'range';
      readonly firstDay: number;
      readonly lastDay: number;
    }
  /** Each day is removed with this probability, chosen by the seed. */
  | { readonly kind: 'random'; readonly fraction: number };

export interface HistoryOptions {
  /** A whole number from 0 to 2^32 - 1. */
  readonly seed: number;
  readonly startDate: CalendarDate;
  readonly days: number;
  readonly startWeightKg: number;
  readonly expenditure: ExpenditureSeries;
  readonly intake: IntakeSeries;
  /**
   * Scale weight is within this many kg of true weight, every value in between
   * equally likely: the plan's "±1 kg" read literally. Left out, no noise.
   * (Ivan, 2026-12-22)
   */
  readonly scaleNoiseKg?: number;
  readonly waterEvent?: WaterEvent;
  readonly removeWeighIns?: Removal;
  readonly removeIntake?: Removal;
}

export interface TrueDay {
  readonly date: CalendarDate;
  readonly expenditureKcal: number;
  readonly intakeKcal: number;
  /** Weight at the weigh-in, before the day's intake and expenditure. */
  readonly weightKg: number;
}

/** `days` is for the engine; `truth` holds the answers, one for every day. */
export interface History {
  readonly days: readonly DayInput[];
  readonly truth: readonly TrueDay[];
}

/**
 * Builds a made-up history with a known answer. The same options always give
 * the same history. Each random choice has its own stream, so removing days or
 * changing the noise leaves every other value as it was.
 */
export function generateHistory(options: HistoryOptions): History {
  const { seed, startDate, days: dayCount, scaleNoiseKg = 0 } = options;
  if (!Number.isInteger(dayCount) || dayCount < 1) {
    throw new RangeError(`A history needs 1 day or more, not ${dayCount}`);
  }
  requireAmplitude(scaleNoiseKg, 'scaleNoiseKg');

  const expenditure = expenditureSeries(options.expenditure, dayCount);
  const intake = intakeSeries(
    options.intake,
    expenditure,
    createRandomStream(seed, 'intake'),
  );
  const waterKg = waterOffsets(options.waterEvent, dayCount);
  const noWeighIn = removedDays(
    options.removeWeighIns,
    dayCount,
    createRandomStream(seed, 'removed weigh-ins'),
  );
  const noIntake = removedDays(
    options.removeIntake,
    dayCount,
    createRandomStream(seed, 'removed intake'),
  );
  const scaleNoise = createRandomStream(seed, 'scale noise');

  const days: DayInput[] = [];
  const truth: TrueDay[] = [];
  let weightKg = options.startWeightKg;
  for (let i = 0; i < dayCount; i++) {
    const date = addDays(startDate, i);
    const scaleWeightKg =
      weightKg + waterKg[i] + within(scaleNoiseKg, scaleNoise);
    truth.push({
      date,
      expenditureKcal: expenditure[i],
      intakeKcal: intake[i],
      weightKg,
    });
    days.push({
      date,
      scaleWeightKg: noWeighIn.has(i) ? null : scaleWeightKg,
      intakeKcal: noIntake.has(i) ? null : intake[i],
    });
    weightKg += (intake[i] - expenditure[i]) / KCAL_PER_KG;
  }
  return { days, truth };
}

function expenditureSeries(
  series: ExpenditureSeries,
  dayCount: number,
): readonly number[] {
  switch (series.kind) {
    case 'constant':
      return new Array<number>(dayCount).fill(series.kcal);
    case 'step': {
      const { fromKcal, toKcal, stepDay } = series;
      requireDay(stepDay, dayCount, 'stepDay');
      if (stepDay === 0) {
        throw new RangeError('stepDay is 1 or later, or there is no step: 0');
      }
      return Array.from({ length: dayCount }, (_, i) =>
        i < stepDay ? fromKcal : toKcal,
      );
    }
    case 'series':
      requireLength(series.kcal, dayCount, 'expenditure');
      return series.kcal;
  }
}

function intakeSeries(
  series: IntakeSeries,
  expenditure: readonly number[],
  random: RandomStream,
): readonly number[] {
  if (series.kind === 'series') {
    requireLength(series.kcal, expenditure.length, 'intake');
    return series.kcal;
  }
  const { variationKcal = 0 } = series;
  requireAmplitude(variationKcal, 'variationKcal');
  return expenditure.map((spentKcal) => {
    const planned =
      series.kind === 'constant' ? series.kcal : spentKcal + series.surplusKcal;
    return planned + within(variationKcal, random);
  });
}

/** The water event's effect on scale weight in kg, for every day. */
function waterOffsets(
  event: WaterEvent | undefined,
  dayCount: number,
): readonly number[] {
  const offsets = new Array<number>(dayCount).fill(0);
  if (!event) {
    return offsets;
  }
  const { startDay, buildDays, offsetKg, lastDay = dayCount - 1 } = event;
  requireRange(startDay, lastDay, dayCount, 'waterEvent');
  if (!Number.isInteger(buildDays) || buildDays < 1) {
    throw new RangeError(`buildDays is 1 day or more, not ${buildDays}`);
  }
  const eventDays = lastDay - startDay + 1;
  if (eventDays < buildDays) {
    throw new RangeError(
      `waterEvent lasts ${eventDays} days and needs ${buildDays} to reach its full offset`,
    );
  }
  for (let i = startDay; i <= lastDay; i++) {
    offsets[i] = offsetKg * Math.min((i - startDay + 1) / buildDays, 1);
  }
  return offsets;
}

function removedDays(
  removal: Removal | undefined,
  dayCount: number,
  random: RandomStream,
): ReadonlySet<number> {
  const everyDay = Array.from({ length: dayCount }, (_, i) => i);
  switch (removal?.kind) {
    case undefined:
      return new Set();
    case 'days':
      if (removal.days.length === 0) {
        throw new RangeError('The list of removed days is empty');
      }
      removal.days.forEach((day) => requireDay(day, dayCount, 'removed day'));
      return new Set(removal.days);
    case 'range': {
      const { firstDay, lastDay } = removal;
      requireRange(firstDay, lastDay, dayCount, 'removed range');
      return new Set(everyDay.slice(firstDay, lastDay + 1));
    }
    case 'random': {
      const { fraction } = removal;
      if (!(fraction >= 0 && fraction <= 1)) {
        throw new RangeError(`fraction is from 0 to 1, not ${fraction}`);
      }
      return new Set(everyDay.filter(() => random() < fraction));
    }
  }
}

/** A random number from -amplitude to +amplitude, all equally likely. */
function within(amplitude: number, random: RandomStream): number {
  return amplitude * (2 * random() - 1);
}

// Bad options throw: a removal outside the history, say, would otherwise do
// nothing and let a test pass without testing anything.

function requireAmplitude(value: number, name: string): void {
  if (!(value >= 0)) {
    throw new RangeError(`${name} is 0 or more, not ${value}`);
  }
}

function requireLength(
  series: readonly number[],
  dayCount: number,
  name: string,
): void {
  if (series.length !== dayCount) {
    throw new RangeError(
      `The ${name} series has ${series.length} values for ${dayCount} days`,
    );
  }
}

function requireDay(day: number, dayCount: number, name: string): void {
  if (!Number.isInteger(day) || day < 0 || day >= dayCount) {
    throw new RangeError(
      `${name} is a day from 0 to ${dayCount - 1}, not ${day}`,
    );
  }
}

function requireRange(
  firstDay: number,
  lastDay: number,
  dayCount: number,
  name: string,
): void {
  requireDay(firstDay, dayCount, `${name} start`);
  requireDay(lastDay, dayCount, `${name} end`);
  if (lastDay < firstDay) {
    throw new RangeError(`${name} ends on ${lastDay}, before ${firstDay}`);
  }
}
