import { BadRequestException, HttpStatus, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { User } from '../auth/user.entity';
import { ImportedDay } from '../food-log/imported-day.entity';
import { LogEntry } from '../food-log/log-entry.entity';
import { WeighIn } from '../weigh-ins/weigh-in.entity';
import { readFullExport } from './export-reader';
import { readUpload } from './export-upload';
import {
  planHistoryImport,
  type HistoryImportPlan,
  type ImportCounts,
  type StoredHistory,
  type UnmarkedDays,
} from './history-import-plan';

/** An import as the API answers it */
export interface HistoryImportView {
  weighIns: ImportCounts;
  days: ImportCounts;
}

// Rows in one statement: Postgres takes at most 65,535 values
const BATCH = 1000;

@Injectable()
export class HistoryImportService {
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  /**
   * All or nothing. Refused with the code UNMARKED_DAYS when the file has days
   * without a mark and it isn't said how they count.
   */
  async import(
    userId: string,
    file: Buffer,
    unmarkedDays?: UnmarkedDays,
  ): Promise<HistoryImportView> {
    const days = await readUpload(file, readFullExport);
    return this.dataSource.transaction(async (manager) => {
      // Another import by this user waits here until this one is saved, and
      // then finds what it saved. Nothing else has to wait but a change of the
      // account itself, of the goal, or the answer to a check-in
      await manager.findOne(User, {
        select: { id: true },
        where: { id: userId },
        lock: { mode: 'for_no_key_update' },
      });
      const plan = planHistoryImport(
        days,
        await storedHistory(manager, userId),
        unmarkedDays,
      );
      if (plan.unanswered > 0) throw needsAnswer(plan.unanswered);
      await save(manager, userId, plan);
      return { weighIns: countsOf(plan.weighIns), days: countsOf(plan.days) };
    });
  }
}

const needsAnswer = (days: number) =>
  new BadRequestException({
    statusCode: HttpStatus.BAD_REQUEST,
    code: 'UNMARKED_DAYS',
    // (draft — Ivan to confirm)
    message: `The export doesn't say for ${days} ${days === 1 ? 'day' : 'days'} whether ${days === 1 ? 'it was' : 'they were'} partly logged. Say how they count.`,
    days,
  });

async function storedHistory(
  manager: EntityManager,
  userId: string,
): Promise<StoredHistory> {
  const weighIns = await manager.findBy(WeighIn, { userId });
  const days = await manager.findBy(ImportedDay, { userId });
  const logged = await manager
    .createQueryBuilder(LogEntry, 'entry')
    // As text: the driver would make a Date in the server's time zone of it
    .select(`DISTINCT to_char(entry.date, 'YYYY-MM-DD')`, 'date')
    .where('entry.userId = :userId', { userId })
    .getRawMany<{ date: string }>();
  return {
    weighIns: new Map(weighIns.map((weighIn) => [weighIn.date, weighIn])),
    days: new Map(days.map((day) => [day.date, day])),
    loggedDates: new Set(logged.map(({ date }) => date)),
  };
}

async function save(
  manager: EntityManager,
  userId: string,
  { weighIns, days }: HistoryImportPlan,
): Promise<void> {
  for (const rows of batches(weighIns.toSave)) {
    await manager
      .createQueryBuilder()
      .insert()
      .into(WeighIn)
      .values(rows.map((row) => ({ ...row, userId, imported: true })))
      // Checked again here: one typed since the history was read stays
      .orUpdate(['weightKg'], ['userId', 'date'], {
        overwriteCondition: { where: { imported: true } },
      })
      .execute();
  }
  for (const rows of batches(days.toSave)) {
    await manager.upsert(
      ImportedDay,
      rows.map((row) => ({ ...row, userId })),
      ['userId', 'date'],
    );
  }
}

function* batches<Row>(rows: readonly Row[]): Generator<Row[]> {
  for (let start = 0; start < rows.length; start += BATCH) {
    yield rows.slice(start, start + BATCH);
  }
}

const countsOf = ({
  added,
  updated,
  unchanged,
  kept,
  leftOut,
}: ImportCounts): ImportCounts => ({
  added,
  updated,
  unchanged,
  kept,
  leftOut,
});
