import { IsOptional, isUUID } from 'class-validator';
import {
  ALLOWED_DATES,
  isCalendarDate,
  IsCalendarDate,
} from '../common/calendar-date';
import { HasExactlyOne } from '../common/has-exactly-one';
import { IsListOf } from '../common/is-list-of';
import type { CalendarDate } from '../expenditure/day';

// The limits of one copy: a year of dates, a leap year too, and as many
// entries as are still made in a moment (all: draft — Ivan to confirm)
const MAX_DATES = 366;
const MAX_CHOSEN_ENTRIES = 500;
export const MAX_COPIED_ENTRIES = 10_000;

/** Chosen entries, or all of a day's, and the dates they are copied to */
export class CopyEntriesDto {
  // The two below are checked here, as this field is always there
  @HasExactlyOne('entryIds', 'fromDate')
  @IsListOf(isCalendarDate, 1, MAX_DATES, `dates ${ALLOWED_DATES}`)
  dates!: CalendarDate[];

  @IsOptional()
  @IsListOf((id) => isUUID(id, 'all'), 1, MAX_CHOSEN_ENTRIES, 'ids')
  entryIds?: string[] | null;

  @IsOptional()
  @IsCalendarDate()
  fromDate?: CalendarDate | null;
}
