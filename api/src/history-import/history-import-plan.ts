import { FIRST_DATE, isCalendarDate, LAST_DATE } from '../common/calendar-date';
import type { CalendarDate } from '../expenditure/day';
import {
  MAX_QUICK_ADD_KCAL,
  MAX_QUICK_ADD_MACRO,
} from '../food-log/log-entry.dto';
import { TYPED_PLACES } from '../foods/food.dto';
import { roundTo, type PartialValues } from '../foods/nutrition';
import {
  KG_PLACES,
  MAX_KG,
  MIN_KG,
  OUTSIDE_KG_LIMITS,
} from '../weigh-ins/weigh-in.dto';
import type { ExportDay } from './export-reader';

/** How the days count that the export has no partly-logged mark for */
export enum UnmarkedDays {
  FULLY_LOGGED = 'FULLY_LOGGED',
  PARTLY_LOGGED = 'PARTLY_LOGGED',
}

/** One day's intake as an import stores it */
export interface DayTotal extends PartialValues {
  partlyLogged: boolean;
}

/** What the user has before the import */
export interface StoredHistory {
  readonly weighIns: ReadonlyMap<
    CalendarDate,
    { weightKg: number; imported: boolean }
  >;
  readonly days: ReadonlyMap<CalendarDate, DayTotal>;
  /** Days with entries logged in Macros */
  readonly loggedDates: ReadonlySet<CalendarDate>;
}

export interface LeftOutDay {
  date: CalendarDate;
  /** A short sentence for the user */
  reason: string;
}

/** What an import does with the weigh-ins, or with the day totals */
export interface ImportCounts {
  added: number;
  /** Imported before, with another value in this file */
  updated: number;
  unchanged: number;
  /** Not taken from the file, as the user entered their own in Macros */
  kept: number;
  leftOut: LeftOutDay[];
}

type Dated<Row> = Row & { date: CalendarDate };

export interface ImportPart<Row> extends ImportCounts {
  /** Those added and updated */
  toSave: Dated<Row>[];
}

export interface HistoryImportPlan {
  weighIns: ImportPart<{ weightKg: number }>;
  days: ImportPart<DayTotal>;
  /**
   * How many days need an answer first: those with food to save, but without a
   * mark. A plan with any must not be saved.
   */
  unanswered: number;
}

// The wording of these (draft — Ivan to confirm)
const WRONG_DATE = `The date is not between ${FIRST_DATE.slice(0, 4)} and ${LAST_DATE.slice(0, 4)}`;
const NO_CALORIES = 'The export has macros for it but no calories';
const shown = (limit: number) => limit.toLocaleString('en-US');
const WRONG_KCAL = `The number of calories is not between 0 and ${shown(MAX_QUICK_ADD_KCAL)}`;
const wrongMacro = (name: string) =>
  `The amount of ${name} is not between 0 and ${shown(MAX_QUICK_ADD_MACRO)} g`;

/**
 * Sorts the days of a full export into what is saved and what is not. Values are
 * rounded to the decimal places Macros keeps, and then held to its limits: those
 * of a weigh-in, and for a day total those of one quick add
 * (draft — Ivan to confirm).
 *
 * A day the file has as 0 kcal is a total of 0, which counts as not logged, as
 * for entries (docs/spec.md, "Logged and partly logged"). A day or weigh-in that
 * is no longer in the file keeps what was imported before
 * (draft — Ivan to confirm).
 */
export function planHistoryImport(
  file: readonly ExportDay[],
  stored: StoredHistory,
  unmarkedDays?: UnmarkedDays,
): HistoryImportPlan {
  const weighIns = emptyPart<{ weightKg: number }>();
  const days = emptyPart<DayTotal>();
  let unanswered = 0;

  for (const day of file) {
    const { date } = day;
    if (day.scaleWeightKg !== null) {
      const before = stored.weighIns.get(date);
      const weightKg = roundTo(day.scaleWeightKg, KG_PLACES);
      sort(weighIns, { date, weightKg }, before, {
        kept: before?.imported === false,
        wrong: isBetween(weightKg, MIN_KG, MAX_KG) ? null : OUTSIDE_KG_LIMITS,
      });
    }

    const { intakeKcal: kcal, proteinG, fatG, carbsG } = day;
    if ([kcal, proteinG, fatG, carbsG].every((value) => value === null)) {
      continue;
    }
    const total = {
      date,
      kcal: rounded(kcal) ?? 0,
      proteinG: rounded(proteinG),
      fatG: rounded(fatG),
      carbsG: rounded(carbsG),
      partlyLogged:
        day.partlyLogged ?? unmarkedDays === UnmarkedDays.PARTLY_LOGGED,
    };
    const isTaken = sort(days, total, stored.days.get(date), {
      kept: stored.loggedDates.has(date),
      wrong: kcal === null ? NO_CALORIES : wrongWith(total),
    });
    if (
      isTaken &&
      total.kcal > 0 &&
      day.partlyLogged === null &&
      unmarkedDays === undefined
    ) {
      unanswered++;
    }
  }
  return { weighIns, days, unanswered };
}

const emptyPart = <Row>(): ImportPart<Row> => ({
  added: 0,
  updated: 0,
  unchanged: 0,
  kept: 0,
  leftOut: [],
  toSave: [],
});

/** Counts one row where it belongs, and says whether the file's value is taken */
function sort<Row extends object>(
  part: ImportPart<Row>,
  row: Dated<Row>,
  before: Row | undefined,
  { kept, wrong }: { kept: boolean; wrong: string | null },
): boolean {
  if (kept) {
    part.kept++;
    return false;
  }
  const reason = isCalendarDate(row.date) ? wrong : WRONG_DATE;
  if (reason !== null) {
    part.leftOut.push({ date: row.date, reason });
    return false;
  }
  if (before && isSame(row, before)) {
    part.unchanged++;
    return true;
  }
  if (before) part.updated++;
  else part.added++;
  part.toSave.push(row);
  return true;
}

function isSame<Row extends object>(row: Dated<Row>, before: Row): boolean {
  return Object.entries(row).every(
    ([field, value]) =>
      field === 'date' || before[field as keyof Row] === value,
  );
}

function wrongWith({ kcal, proteinG, fatG, carbsG }: DayTotal): string | null {
  if (!isBetween(kcal, 0, MAX_QUICK_ADD_KCAL)) return WRONG_KCAL;
  const macros = { protein: proteinG, fat: fatG, carbs: carbsG };
  for (const [name, grams] of Object.entries(macros)) {
    if (grams !== null && !isBetween(grams, 0, MAX_QUICK_ADD_MACRO)) {
      return wrongMacro(name);
    }
  }
  return null;
}

const rounded = (value: number | null) =>
  value === null ? null : roundTo(value, TYPED_PLACES);

const isBetween = (value: number, min: number, max: number) =>
  value >= min && value <= max;
