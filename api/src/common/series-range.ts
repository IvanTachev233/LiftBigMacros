import { BadRequestException } from '@nestjs/common';
import { addDays, daysBetween, type CalendarDate } from '../expenditure/day';

// The days one series can cover, about twenty years
// (draft — Ivan to confirm)
const MAX_SERIES_DAYS = 7320;

/**
 * The first and last day of a series with a row for each day, or `null` when
 * it has none. A bound left out is the first or the last day there is data for,
 * as the API doesn't know the user's today (draft — Ivan to confirm).
 *
 * A range of more than MAX_SERIES_DAYS is refused when `from` is given. When it
 * is left out, the series starts later instead: "everything" keeps working for
 * a longer history, and always has its latest days
 * (draft — Ivan to confirm).
 *
 * @param name what the message calls the series, such as "A weight series"
 */
export function seriesRange(
  name: string,
  range: { from?: CalendarDate; to?: CalendarDate },
  data: { first?: CalendarDate; last?: CalendarDate },
): { from: CalendarDate; to: CalendarDate } | null {
  const from = range.from ?? data.first;
  const to = range.to ?? data.last;
  if (from === undefined || to === undefined || from > to) return null;

  const days = daysBetween(from, to) + 1;
  if (days <= MAX_SERIES_DAYS) return { from, to };
  if (range.from !== undefined) {
    throw new BadRequestException(
      `${name} covers at most ${MAX_SERIES_DAYS} days; ${from} to ${to} is ${days}`,
    );
  }
  return { from: addDays(to, 1 - MAX_SERIES_DAYS), to };
}

/** Every date from `from` to `to`, both included */
export function datesIn({
  from,
  to,
}: {
  from: CalendarDate;
  to: CalendarDate;
}): CalendarDate[] {
  return Array.from({ length: daysBetween(from, to) + 1 }, (_, i) =>
    addDays(from, i),
  );
}
