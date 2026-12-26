import { formatDate } from '@angular/common';
import { localDay } from '../../core/local-date';
import { StripDay } from '../../shared/ui/week-strip.component';

/** The dates the API takes */
export const FIRST_DATE = '1900-01-01';
export const LAST_DATE = '2199-12-31';

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** A YYYY-MM-DD date moved by whole days on the device's calendar */
function dateAt(date: string, days = 0): Date {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day + days);
}

export function addDays(date: string, days: number): string {
  return localDay(dateAt(date, days));
}

/** From one date to a later one, however long the days between are when the clocks change */
export function daysBetween(from: string, to: string): number {
  return (Date.parse(to) - Date.parse(from)) / 86_400_000;
}

export function mondayOf(date: string): string {
  return addDays(date, -((dateAt(date).getDay() + 6) % 7));
}

/** The seven days from a Monday on, for the week strip */
export function weekFrom(monday: string, today: string): StripDay[] {
  return WEEKDAYS.map((weekday, i) => {
    const date = addDays(monday, i);
    // Marks for logged days would take a request for each day
    return { date, weekday, day: Number(date.slice(8)), today: date === today, dot: null };
  });
}

/** "Today", "Yesterday", "Tomorrow", or e.g. "Fri 25 Dec" */
export function dayTitle(date: string, today: string): string {
  switch (date) {
    case today:
      return 'Today';
    case addDays(today, -1):
      return 'Yesterday';
    case addDays(today, 1):
      return 'Tomorrow';
    default:
      return weekdayDate(date);
  }
}

/** As dayTitle, within a sentence: "today", or "Fri 25 Dec" */
export function dayInSentence(date: string, today: string): string {
  const title = dayTitle(date, today);
  return /\d/.test(title) ? title : title.toLowerCase();
}

/** "Fri 25 Dec" */
export function weekdayDate(date: string): string {
  return formatDate(dateAt(date), 'EEE d MMM', 'en-US');
}

/** "Friday, 25 December 2026" */
export function fullDate(date: string): string {
  return formatDate(dateAt(date), 'EEEE, d MMMM y', 'en-US');
}

/** "25 Dec 2026" */
export function shortDate(date: string): string {
  return formatDate(dateAt(date), 'd MMM y', 'en-US');
}

/** "25 December 2026" */
export function longDate(date: string): string {
  return formatDate(dateAt(date), 'd MMMM y', 'en-US');
}

/** "1 Jun – 25 Sep 2026", with both years when they differ */
export function periodText(from: string, to: string): string {
  const start = from.slice(0, 4) === to.slice(0, 4) ? formatDate(dateAt(from), 'd MMM', 'en-US') : shortDate(from);
  return from === to ? shortDate(from) : `${start} – ${shortDate(to)}`;
}

/** The device's time as HH:MM */
export function timeNow(): string {
  return formatDate(new Date(), 'HH:mm', 'en-US');
}
