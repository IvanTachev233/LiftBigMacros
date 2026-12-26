import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThanOrEqual, Repository, SelectQueryBuilder } from 'typeorm';
import { BodyData } from '../body-data/body-data.entity';
import {
  FIRST_DATE,
  LAST_DATE,
  type DateRangeDto,
} from '../common/calendar-date';
import type { CalendarDate } from '../expenditure/day';
import { EXPENDITURE_ALGORITHM_VERSION } from '../expenditure/expenditure-filter';
import { ImportedDay } from '../food-log/imported-day.entity';
import { LogDay } from '../food-log/log-day.entity';
import { LogEntry } from '../food-log/log-entry.entity';
import { WeighIn } from '../weigh-ins/weigh-in.entity';
import {
  expenditureSeries,
  type DayIntake,
  type ExpenditureRow,
} from './expenditure-series';

/** What an estimate can't start without */
export enum MissingForEstimate {
  BODY_DATA = 'BODY_DATA',
  WEIGH_IN = 'WEIGH_IN',
}

export interface ExpenditureView {
  algorithmVersion: string;
  /** Why there are no days yet, or `null` (draft — Ivan to confirm) */
  missing: MissingForEstimate | null;
  days: ExpenditureRow[];
}

@Injectable()
export class ExpenditureService {
  constructor(
    @InjectRepository(BodyData)
    private readonly bodyData: Repository<BodyData>,
    @InjectRepository(WeighIn)
    private readonly weighIns: Repository<WeighIn>,
    @InjectRepository(LogEntry)
    private readonly entries: Repository<LogEntry>,
    @InjectRepository(ImportedDay)
    private readonly importedDays: Repository<ImportedDay>,
  ) {}

  /** Worked out anew on every call; nothing is stored (ADR 0002) */
  async series(userId: string, range: DateRangeDto): Promise<ExpenditureView> {
    // From the start, not from range.from: every estimate needs them all
    const to = range.to ?? LAST_DATE;
    const [body, weighIns, usableIntake] = await Promise.all([
      this.bodyData.findOneBy({ userId }),
      this.weighIns.find({
        select: { date: true, weightKg: true },
        where: { userId, date: LessThanOrEqual(to) },
        order: { date: 'ASC' },
      }),
      this.usableIntake(userId, { from: FIRST_DATE, to }),
    ]);
    const view = (
      missing: MissingForEstimate | null,
      days: ExpenditureRow[] = [],
    ) => ({ algorithmVersion: EXPENDITURE_ALGORITHM_VERSION, missing, days });

    if (!body) return view(MissingForEstimate.BODY_DATA);
    if (weighIns.length === 0) return view(MissingForEstimate.WEIGH_IN);
    return view(
      null,
      expenditureSeries({ weighIns, usableIntake }, body, range),
    );
  }

  /**
   * The usable days of docs/spec.md, "Logged and partly logged", from `from` to
   * `to`, today among them if it is in there. An imported total counts only on
   * a day without entries.
   */
  async usableIntake(
    userId: string,
    range: Required<DateRangeDto>,
  ): Promise<DayIntake[]> {
    const [logged, imported] = await Promise.all([
      this.usableDays(this.entries, userId, range)
        .addSelect('SUM(day.kcal)', 'kcal')
        .groupBy('day.date')
        .having('SUM(day.kcal) > 0')
        .getRawMany<{ date: CalendarDate; kcal: string }>(),
      this.usableDays(this.importedDays, userId, range)
        .addSelect('day.kcal', 'kcal')
        .andWhere('day.kcal > 0')
        .andWhere('NOT day.partlyLogged')
        .andWhere(
          (qb) =>
            `NOT EXISTS ${qb
              .subQuery()
              .select('1')
              .from(LogEntry, 'entry')
              .where('entry.userId = day.userId')
              .andWhere('entry.date = day.date')
              .getQuery()}`,
        )
        .getRawMany<{ date: CalendarDate; kcal: string }>(),
    ]);
    return (
      [...logged, ...imported]
        // Postgres answers decimals as text
        .map(({ date, kcal }) => ({ date, kcal: Number(kcal) }))
        .sort((a, b) => (a.date < b.date ? -1 : 1))
    );
  }

  /** The user's rows of the range, without the days they marked partly logged */
  private usableDays<Row extends LogEntry | ImportedDay>(
    rows: Repository<Row>,
    userId: string,
    range: Required<DateRangeDto>,
  ): SelectQueryBuilder<Row> {
    return (
      rows
        .createQueryBuilder('day')
        // As text: the driver would make a Date in the server's time zone of it
        .select(`to_char(day.date, 'YYYY-MM-DD')`, 'date')
        .where('day.userId = :userId', { userId })
        .andWhere('day.date BETWEEN :from AND :to', range)
        .andWhere(
          (qb) =>
            `NOT EXISTS ${qb
              .subQuery()
              .select('1')
              .from(LogDay, 'marked')
              .where('marked.userId = day.userId')
              .andWhere('marked.date = day.date')
              .andWhere('marked.partlyLogged')
              .getQuery()}`,
        )
    );
  }
}
