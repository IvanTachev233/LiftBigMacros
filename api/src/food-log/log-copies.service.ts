import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Any, DataSource, EntityManager, FindOptionsWhere, In } from 'typeorm';
import type { CalendarDate } from '../expenditure/day';
import { OwnFood } from '../foods/own-food.entity';
import { Recipe } from '../recipes/recipe.entity';
import { noSuchEntry } from './food-log.service';
import { MAX_COPIED_ENTRIES, type CopyEntriesDto } from './log-copy.dto';
import { LogEntry } from './log-entry.entity';

/** A copy as the API answers it */
export interface CopyView {
  /** For undoing it */
  id: string;
  /** How many entries it made */
  entries: number;
}

// What a copied entry has of its own. Every other column is copied, also one
// that is added to the table later
const OWN_COLUMNS = ['id', 'date', 'createdAt', 'copyId'];

@Injectable()
export class LogCopiesService {
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  /** Adds to the target days; what they have stays */
  copy(userId: string, dto: CopyEntriesDto): Promise<CopyView> {
    return this.dataSource.transaction(async (manager) => {
      const sourceIds = await findSources(manager, userId, dto);
      const wanted = sourceIds.length * dto.dates.length;
      if (wanted > MAX_COPIED_ENTRIES) {
        throw new BadRequestException(
          `A copy makes at most ${MAX_COPIED_ENTRIES} entries`,
        );
      }
      // Any sends the ids as one list, In each on its own: there can be 10,000
      await lockLinked(manager, { userId, id: Any(sourceIds) });
      const id = randomUUID();
      const entries = await insertCopies(
        manager,
        userId,
        id,
        sourceIds,
        dto.dates,
      );
      // One was deleted since it was found: all or nothing
      // (draft — Ivan to confirm)
      if (entries < wanted) throw noSuchEntry();
      return { id, entries };
    });
  }

  /**
   * Removes what the copy made, also what was changed since
   * (draft — Ivan to confirm)
   */
  undo(userId: string, copyId: string): Promise<void> {
    return this.dataSource.transaction(async (manager) => {
      await lockLinked(manager, { userId, copyId });
      const { affected } = await manager.delete(LogEntry, { userId, copyId });
      if (!affected) throw new NotFoundException('There is no such copy');
    });
  }
}

async function findSources(
  manager: EntityManager,
  userId: string,
  { entryIds, fromDate }: CopyEntriesDto,
): Promise<string[]> {
  const found = await manager.find(LogEntry, {
    select: { id: true },
    // The DTO let through one of the two
    where: {
      userId,
      ...(entryIds ? { id: In(entryIds) } : { date: fromDate! }),
    },
  });
  if (entryIds && found.length < entryIds.length) throw noSuchEntry();
  if (found.length === 0) {
    throw new BadRequestException('This day has no entries to copy');
  }
  return found.map(({ id }) => id);
}

/**
 * Keeps the foods and recipes these entries link to from being deleted until
 * the end of the transaction, and waits for one that is being deleted. A
 * deletion locks the food or recipe and then every entry made from it, so this
 * comes before the entries, in the order of the ids. Only a deletion waits for
 * these locks, so saving a recipe, which locks it before its foods, is not in
 * their way. Without this, copying would fail on one deleted meanwhile.
 */
async function lockLinked(
  manager: EntityManager,
  entries: FindOptionsWhere<LogEntry>,
): Promise<void> {
  const lock = (source: typeof OwnFood | typeof Recipe, link: string) => {
    const linked = manager
      .createQueryBuilder(LogEntry, 'entry')
      .select(`entry.${link}`)
      .where(entries);
    return manager
      .createQueryBuilder<OwnFood | Recipe>(source, 'source')
      .select('source.id')
      .setLock('for_key_share')
      .where(`source.id IN (${linked.getQuery()})`, linked.getParameters())
      .orderBy('source.id')
      .getMany();
  };
  await lock(OwnFood, 'foodId');
  await lock(Recipe, 'recipeId');
}

/**
 * One statement, so that it is quick for many entries. Its time is the same for
 * all of them, so the copies of a day are set a microsecond apart, in the order
 * their entries were added (draft — Ivan to confirm). now() would be from before
 * the wait for the locks, and an entry added meanwhile would come after them.
 */
async function insertCopies(
  manager: EntityManager,
  userId: string,
  copyId: string,
  sourceIds: string[],
  dates: CalendarDate[],
): Promise<number> {
  const copied = manager.connection
    .getMetadata(LogEntry)
    .columns.map((column) => column.databaseName)
    .filter((name) => !OWN_COLUMNS.includes(name))
    .map((name) => `"${name}"`)
    .join();
  const made: unknown[] = await manager.query(
    `INSERT INTO "log_entry" (${copied}, "copyId", "date", "createdAt")
     SELECT ${copied}, $1, "target",
       statement_timestamp() + interval '1 microsecond' * row_number() OVER (
         PARTITION BY "target" ORDER BY "createdAt", "id"
       )
     FROM "log_entry" CROSS JOIN unnest($2::date[]) AS "target"
     WHERE "userId" = $4 AND "id" = ANY($3::uuid[])
     RETURNING "id"`,
    [copyId, dates, sourceIds, userId],
  );
  return made.length;
}
