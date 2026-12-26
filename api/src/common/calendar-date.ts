import { IsOptional, ValidateBy, ValidationArguments } from 'class-validator';
import { addDays, daysBetween, type CalendarDate } from '../expenditure/day';

// The dates the API takes (draft — Ivan to confirm). Not a rule about when
// something can be logged: Postgres has no year 0000, and the limits keep a
// series with one row per day from running to millions of rows.
export const FIRST_DATE: CalendarDate = '1900-01-01';
export const LAST_DATE: CalendarDate = '2199-12-31';

const yearOf = (date: CalendarDate) => date.slice(0, 4);

/** Which dates the API takes, for the messages that say so */
export const ALLOWED_DATES = `between ${yearOf(FIRST_DATE)} and ${yearOf(LAST_DATE)}, written as YYYY-MM-DD`;

export function isCalendarDate(value: unknown): value is CalendarDate {
  if (typeof value !== 'string') return false;
  try {
    // Throws for anything that is not a real date as YYYY-MM-DD
    addDays(value, 0);
  } catch {
    return false;
  }
  return value >= FIRST_DATE && value <= LAST_DATE;
}

/** A real calendar date as YYYY-MM-DD, such as 2026-12-23 but not 2026-02-30. */
export function IsCalendarDate(): PropertyDecorator {
  return ValidateBy({
    name: 'isCalendarDate',
    validator: {
      validate: isCalendarDate,
      defaultMessage: (args?: ValidationArguments) =>
        `${args?.property} must be a real date ${ALLOWED_DATES}`,
    },
  });
}

// Everywhere on earth it is UTC's date, the one before or the one after
const isTodaySomewhere = (date: CalendarDate) =>
  Math.abs(daysBetween(new Date().toISOString().slice(0, 10), date)) <= 1;

/**
 * The user's today, as far as the API can tell. It says nothing about what is
 * not a date: IsCalendarDate, next to it, does.
 */
export function IsTodaySomewhere(message: string): PropertyDecorator {
  return ValidateBy({
    name: 'isTodaySomewhere',
    validator: {
      validate: (date: unknown) =>
        !isCalendarDate(date) || isTodaySomewhere(date),
      defaultMessage: () => message,
    },
  });
}

// Says nothing when a bound is missing or not a date: that has its own message
function StartsBeforeEnd(): PropertyDecorator {
  return ValidateBy({
    name: 'startsBeforeEnd',
    validator: {
      validate: (from: unknown, args?: ValidationArguments) => {
        const { to } = args?.object as DateRangeDto;
        return !isCalendarDate(from) || !isCalendarDate(to) || from <= to;
      },
      defaultMessage: () => 'from must not be after to',
    },
  });
}

/** The `:date` of a route */
export class DateParamDto {
  @IsCalendarDate()
  date!: CalendarDate;
}

/** `?from=&to=`: both days are included, and either can be left out */
export class DateRangeDto {
  @IsOptional()
  @IsCalendarDate()
  @StartsBeforeEnd()
  from?: CalendarDate;

  @IsOptional()
  @IsCalendarDate()
  to?: CalendarDate;
}
