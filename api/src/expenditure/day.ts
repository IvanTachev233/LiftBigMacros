/** Energy in one kilogram of body weight, the same for gaining and losing (ADR 0002). */
export const KCAL_PER_KG = 7700;

/** A calendar date as `YYYY-MM-DD`. */
export type CalendarDate = string;

/** What the engine sees of one day. `null` means missing. */
export interface DayInput {
  readonly date: CalendarDate;
  readonly scaleWeightKg: number | null;
  readonly intakeKcal: number | null;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Midnight UTC of a date. UTC has no clock changes, so every day is as long. */
function toUtcMs(date: CalendarDate): number {
  const ms = Date.parse(`${date}T00:00:00Z`);
  // The round trip also catches dates that roll over, such as 30 February.
  if (Number.isNaN(ms) || toCalendarDate(ms) !== date) {
    throw new RangeError(`Not a calendar date (YYYY-MM-DD): "${date}"`);
  }
  return ms;
}

function toCalendarDate(utcMs: number): CalendarDate {
  return new Date(utcMs).toISOString().slice(0, 10);
}

/** The date a whole number of days later, or earlier when negative. */
export function addDays(date: CalendarDate, days: number): CalendarDate {
  if (!Number.isInteger(days)) {
    throw new RangeError(`Not a whole number of days: ${days}`);
  }
  return toCalendarDate(toUtcMs(date) + days * MS_PER_DAY);
}

/** Days from one date to another: 1 for the next day, negative for earlier. */
export function daysBetween(from: CalendarDate, to: CalendarDate): number {
  return (toUtcMs(to) - toUtcMs(from)) / MS_PER_DAY;
}
