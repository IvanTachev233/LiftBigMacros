import { IntakeDay } from '../../core/nutrition.service';
import { WeighIn } from '../../core/weigh-ins.service';
import { addDays, daysBetween, mondayOf } from '../log/days';

/** Half for a partly logged day, which keeps a streak going (Ivan's design, 2026-12-26) */
export type HabitMark = 'done' | 'half';

/** The marks up to today by date, in date order */
export type HabitMarks = ReadonlyMap<string, HabitMark>;

export const weighInMarks = (weighIns: readonly WeighIn[], today: string): HabitMarks =>
  new Map(weighIns.filter(({ date }) => date <= today).map(({ date }) => [date, 'done' as const]));

/** A day that comes to 0 kcal counts as empty, as in the check-in */
export const foodMarks = (days: readonly IntakeDay[], today: string): HabitMarks =>
  new Map(
    days
      .filter(({ date, kcal, partlyLogged }) => date <= today && (partlyLogged || kcal > 0))
      .map(({ date, partlyLogged }) => [date, partlyLogged ? ('half' as const) : ('done' as const)]),
  );

/** How many days of the week that today is in have a mark */
export const daysThisWeek = (marks: HabitMarks, today: string) =>
  Array.from(marks.keys()).filter((date) => date >= mondayOf(today)).length;

/** Without a mark today it still stands, until the day is over (draft — Ivan to confirm) */
export function currentStreak(marks: HabitMarks, today: string): number {
  let date = marks.has(today) ? today : addDays(today, -1);
  let days = 0;
  for (; marks.has(date); date = addDays(date, -1)) days++;
  return days;
}

export function longestStreak(marks: HabitMarks): number {
  let [longest, run, before] = [0, 0, ''];
  for (const date of Array.from(marks.keys())) {
    run = before && daysBetween(before, date) === 1 ? run + 1 : 1;
    before = date;
    longest = Math.max(longest, run);
  }
  return longest;
}

export interface MonthDay {
  date: string;
  day: number;
  mark: HabitMark | null;
  /** Neither missed nor still to come: from the first mark on */
  asked: boolean;
}

/** A month, given as YYYY-MM, in weeks from Monday */
export function monthOf(month: string, marks: HabitMarks, today: string) {
  const first = `${month}-01`;
  const [year, number] = month.split('-').map(Number);
  const length = new Date(year, number, 0).getDate();
  const start = Array.from(marks.keys())[0] ?? today;
  const days = Array.from({ length }, (_, i): MonthDay => {
    const date = addDays(first, i);
    return { date, day: i + 1, mark: marks.get(date) ?? null, asked: date >= start && date <= today };
  });
  return {
    /** Empty places before the first */
    lead: daysBetween(mondayOf(first), first),
    days,
    asked: days.filter(({ asked }) => asked).length,
    marked: days.filter(({ mark }) => mark).length,
    half: days.filter(({ mark }) => mark === 'half').length,
  };
}
