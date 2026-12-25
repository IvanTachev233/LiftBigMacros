import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThanOrEqual, Repository } from 'typeorm';
import { BodyData } from '../body-data/body-data.entity';
import { LAST_DATE, type DateRangeDto } from '../common/calendar-date';
import type { CalendarDate } from '../expenditure/day';
import { EXPENDITURE_ALGORITHM_VERSION } from '../expenditure/expenditure-filter';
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
      this.usableIntake(userId, to),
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

  /** The days of docs/spec.md, "Logged and partly logged", up to `to` */
  private async usableIntake(
    userId: string,
    to: CalendarDate,
  ): Promise<DayIntake[]> {
    const rows = await this.entries
      .createQueryBuilder('entry')
      // As text: the driver would make a Date in the server's time zone of it
      .select(`to_char(entry.date, 'YYYY-MM-DD')`, 'date')
      .addSelect('SUM(entry.kcal)', 'kcal')
      .where('entry.userId = :userId', { userId })
      .andWhere('entry.date <= :to', { to })
      .andWhere((qb) => {
        const marked = qb
          .subQuery()
          .select('1')
          .from(LogDay, 'marked')
          .where('marked.userId = entry.userId')
          .andWhere('marked.date = entry.date')
          .andWhere('marked.partlyLogged')
          .getQuery();
        return `NOT EXISTS ${marked}`;
      })
      .groupBy('entry.date')
      .having('SUM(entry.kcal) > 0')
      .orderBy('entry.date', 'ASC')
      .getRawMany<{ date: CalendarDate; kcal: string }>();
    // Postgres answers a sum of decimals as text
    return rows.map(({ date, kcal }) => ({ date, kcal: Number(kcal) }));
  }
}
