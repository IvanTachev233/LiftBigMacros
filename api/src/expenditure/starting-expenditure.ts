import type { CalendarDate } from './day';

/** The two values the formula has a figure for (ADR 0006). */
export enum Sex {
  MALE = 'MALE',
  FEMALE = 'FEMALE',
}

/** The user's own rating of how active they are. */
export enum ActivityLevel {
  MOSTLY_SITTING = 'MOSTLY_SITTING',
  LIGHTLY_ACTIVE = 'LIGHTLY_ACTIVE',
  MODERATELY_ACTIVE = 'MODERATELY_ACTIVE',
  VERY_ACTIVE = 'VERY_ACTIVE',
  EXTREMELY_ACTIVE = 'EXTREMELY_ACTIVE',
}

// The Mifflin-St Jeor equation and the activity factors of ADR 0006
// (draft — Ivan to confirm)
const KCAL_PER_KG_AT_REST = 10;
const KCAL_PER_CM_AT_REST = 6.25;
const KCAL_PER_YEAR_AT_REST = -5;
const KCAL_FOR_SEX: Record<Sex, number> = {
  [Sex.MALE]: 5,
  [Sex.FEMALE]: -161,
};
const ACTIVITY_FACTOR: Record<ActivityLevel, number> = {
  [ActivityLevel.MOSTLY_SITTING]: 1.2,
  [ActivityLevel.LIGHTLY_ACTIVE]: 1.375,
  [ActivityLevel.MODERATELY_ACTIVE]: 1.55,
  [ActivityLevel.VERY_ACTIVE]: 1.725,
  [ActivityLevel.EXTREMELY_ACTIVE]: 1.9,
};

export interface StartingInput {
  readonly sex: Sex;
  /** In years; see `ageInYearOf`. */
  readonly age: number;
  readonly heightCm: number;
  readonly activityLevel: ActivityLevel;
  readonly weightKg: number;
}

/**
 * The figure the estimate of expenditure starts from, in whole kcal: what the
 * body uses at rest, by a formula, times a factor for the activity level.
 *
 * The limits on age and height are the API's to check, not this function's: an
 * imported history can start when the user was younger than they allow
 * (draft — Ivan to confirm).
 *
 * @throws {RangeError} when a number is not finite, or the result is not above
 * 0, which the filter can't start from
 */
export function startingExpenditure({
  sex,
  age,
  heightCm,
  activityLevel,
  weightKg,
}: StartingInput): number {
  for (const [name, value] of Object.entries({ age, heightCm, weightKg })) {
    // Also false for a string, which would otherwise be multiplied.
    if (!Number.isFinite(value)) {
      throw new RangeError(`The ${name} is not a finite number`);
    }
  }
  const atRest =
    KCAL_PER_KG_AT_REST * weightKg +
    KCAL_PER_CM_AT_REST * heightCm +
    KCAL_PER_YEAR_AT_REST * age +
    KCAL_FOR_SEX[sex];
  const kcal = Math.round(atRest * ACTIVITY_FACTOR[activityLevel]);
  // Not a number for a sex or an activity level that isn't listed.
  if (!Number.isFinite(kcal) || kcal <= 0) {
    throw new RangeError(
      'The formula gives no figure above 0 for this body data',
    );
  }
  return kcal;
}

/**
 * The age to use on a date: its calendar year minus the year of birth. Only the
 * year is stored, so before the birthday this is one year too high, which makes
 * the start at most 9.5 kcal too low before rounding (draft — Ivan to confirm).
 */
export function ageInYearOf(date: CalendarDate, yearOfBirth: number): number {
  return Number(date.slice(0, 4)) - yearOfBirth;
}
