import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, Repository } from 'typeorm';
import {
  FIRST_DATE,
  LAST_DATE,
  type DateRangeDto,
} from '../common/calendar-date';
import type { CalendarDate } from '../expenditure/day';
import { nutrientsOf } from '../food-log/food-log.service';
import { ImportedDay } from '../food-log/imported-day.entity';
import { LogDay } from '../food-log/log-day.entity';
import { LogEntry } from '../food-log/log-entry.entity';
import type { PartialValues } from '../foods/nutrition';
import {
  averagesOf,
  counts,
  valueOfDay,
  type EatenDay,
  type EatenLine,
  type ValueName,
  type ValueSum,
} from './nutrition-sums';
import type { PeriodDto } from './nutrition.dto';

/** The nutrition of one day, or the daily average of a longer period */
export interface NutritionView {
  from: CalendarDate;
  to: CalendarDate;
  /** How many days it is the average of */
  days: number;
  /** The entries on them; an imported total has none */
  foods: number;
  /** Without those that no food has a value for: they are unknown, not 0 */
  values: Partial<Record<ValueName, ValueSum>>;
}

/** A day's calories and macros. A macro is null when no food has it */
export interface IntakeDayView extends PartialValues {
  date: CalendarDate;
  partlyLogged: boolean;
}

/** What a day has of one value */
export interface ValueDayView extends ValueSum {
  date: CalendarDate;
  partlyLogged: boolean;
}

@Injectable()
export class NutritionService {
  constructor(
    @InjectRepository(LogEntry)
    private readonly entries: Repository<LogEntry>,
    @InjectRepository(ImportedDay)
    private readonly importedDays: Repository<ImportedDay>,
    @InjectRepository(LogDay)
    private readonly marks: Repository<LogDay>,
  ) {}

  /**
   * One day is answered as it is. A longer period leaves out the days that
   * don't count; its end is the user's yesterday, as today isn't over.
   */
  async period(userId: string, period: PeriodDto): Promise<NutritionView> {
    const { from, to } = period;
    const all = await this.eaten(userId, period, { nutrients: true });
    const days =
      from === to
        ? all.filter(({ lines }) => lines.length > 0)
        : all.filter(counts);
    const lines = days.flatMap((day) => day.lines);
    return {
      from,
      to,
      days: days.length,
      foods: lines.filter(({ imported }) => !imported).length,
      values: averagesOf(days),
    };
  }

  /** Every day with food or a mark, in date order */
  async intake(userId: string, range: DateRangeDto): Promise<IntakeDayView[]> {
    const days = await this.eaten(userId, range, { nutrients: false });
    return days.map((day) => {
      const macro = (name: 'proteinG' | 'fatG' | 'carbsG') => {
        const { amount } = valueOfDay(day, name);
        return day.lines.some((line) => line[name] !== null) ? amount : null;
      };
      return {
        date: day.date,
        partlyLogged: day.partlyLogged,
        kcal: valueOfDay(day, 'kcal').amount,
        proteinG: macro('proteinG'),
        fatG: macro('fatG'),
        carbsG: macro('carbsG'),
      };
    });
  }

  /** One value of every day with food, in date order */
  async valueByDay(
    userId: string,
    value: ValueName,
    range: DateRangeDto,
  ): Promise<ValueDayView[]> {
    const days = await this.eaten(userId, range, { nutrients: true });
    return days
      .filter(({ lines }) => lines.length > 0)
      .map((day) => ({
        date: day.date,
        partlyLogged: day.partlyLogged,
        ...valueOfDay(day, value),
      }));
  }

  /** An imported total counts only on a day without entries */
  private async eaten(
    userId: string,
    { from = FIRST_DATE, to = LAST_DATE }: DateRangeDto,
    { nutrients }: { nutrients: boolean },
  ): Promise<EatenDay[]> {
    const where = { userId, date: Between(from, to) };
    const [entries, imported, marks] = await Promise.all([
      this.entries.find({
        select: {
          id: true,
          date: true,
          kcal: true,
          proteinG: true,
          fatG: true,
          carbsG: true,
          ...(nutrients && {
            grams: true,
            servingCount: true,
            nutrientsPer100g: true,
            recipeServings: true,
            recipeCookedGrams: true,
            recipeNutrients: true,
          }),
        },
        where,
      }),
      this.importedDays.findBy(where),
      this.marks.findBy({ ...where, partlyLogged: true }),
    ]);

    const days = new Map<CalendarDate, EatenDay>();
    const on = (date: CalendarDate): EatenDay => {
      const day = days.get(date) ?? { date, partlyLogged: false, lines: [] };
      days.set(date, day);
      return day;
    };
    for (const entry of entries) {
      const line: EatenLine = { ...valuesOf(entry) };
      if (nutrients) Object.assign(line, nutrientsOf(entry));
      on(entry.date).lines.push(line);
    }
    for (const total of imported) {
      if (days.has(total.date)) continue;
      const day = on(total.date);
      day.partlyLogged = total.partlyLogged;
      day.lines.push({ ...valuesOf(total), imported: true });
    }
    for (const { date } of marks) on(date).partlyLogged = true;
    return [...days.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
  }
}

const valuesOf = ({
  kcal,
  proteinG,
  fatG,
  carbsG,
}: PartialValues): PartialValues => ({ kcal, proteinG, fatG, carbsG });
