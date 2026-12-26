import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { AuthSession } from '../auth/auth-session.entity';
import { User } from '../auth/user.entity';
import { BodyData } from '../body-data/body-data.entity';
import { CheckIn } from '../check-ins/check-in.entity';
import { Dashboard } from '../dashboard/dashboard.entity';
import { EmailCode } from '../email-codes/email-code.entity';
import { ImportedDay } from '../food-log/imported-day.entity';
import { LogDay } from '../food-log/log-day.entity';
import { LogEntry } from '../food-log/log-entry.entity';
import { OwnFood } from '../foods/own-food.entity';
import { DailyTarget } from '../goals/daily-target.entity';
import { Goal } from '../goals/goal.entity';
import { NutrientTarget } from '../nutrient-targets/nutrient-target.entity';
import { Recipe } from '../recipes/recipe.entity';
import { WeighIn } from '../weigh-ins/weigh-in.entity';

/** Goes up when a part of the file is renamed, moved or gone */
const FORMAT = 1;

export type AccountExport = Awaited<ReturnType<typeof read>>;

// The whole file is one user's, so no row says whose it is
function withoutOwner<T extends { userId: string }>(row: T): Omit<T, 'userId'> {
  const rest: Partial<T> = { ...row };
  delete rest.userId;
  return rest as Omit<T, 'userId'>;
}

/**
 * Everything the database holds of a user, table by table and under the
 * columns' own names, which carry their units. Left out are what proves who the
 * user is (the hashes of the password, codes and tokens) and the counters that
 * guard the login. A new table is added here; the e2e test of the account's
 * data fails until it is.
 */
async function read(manager: EntityManager, userId: string) {
  const mine = { where: { userId } };
  const { id, email, emailVerifiedAt, createdAt } = await manager.findOneOrFail(
    User,
    {
      where: { id: userId },
      select: { id: true, email: true, emailVerifiedAt: true, createdAt: true },
    },
  );
  // One after the other: a transaction has a single connection
  const sessions = await manager.find(AuthSession, {
    ...mine,
    select: {
      id: true,
      createdAt: true,
      lastUsedAt: true,
      idleExpiresAt: true,
      absoluteExpiresAt: true,
      revokedAt: true,
    },
    order: { createdAt: 'ASC' },
  });
  const emailCodes = await manager.find(EmailCode, {
    ...mine,
    select: {
      id: true,
      purpose: true,
      createdAt: true,
      sentAt: true,
      expiresAt: true,
      usedAt: true,
      attempts: true,
    },
    order: { createdAt: 'ASC' },
  });
  const bodyData = await manager.findOne(BodyData, mine);
  const goals = await manager.find(Goal, {
    ...mine,
    order: { startsOn: 'ASC' },
  });
  const dailyTargets = await manager.find(DailyTarget, {
    ...mine,
    order: { startsOn: 'ASC' },
  });
  const checkIns = await manager.find(CheckIn, {
    ...mine,
    order: { weekStartsOn: 'ASC' },
  });
  const nutrientTargets = await manager.find(NutrientTarget, {
    ...mine,
    order: { nutrient: 'ASC' },
  });
  const weighIns = await manager.find(WeighIn, {
    ...mine,
    order: { date: 'ASC' },
  });
  const foods = await manager.find(OwnFood, {
    ...mine,
    relations: { servings: true },
    order: { name: 'ASC', id: 'ASC', servings: { position: 'ASC' } },
  });
  const recipes = await manager.find(Recipe, {
    ...mine,
    relations: { ingredients: true },
    order: { name: 'ASC', id: 'ASC', ingredients: { position: 'ASC' } },
  });
  const logEntries = await manager.find(LogEntry, {
    ...mine,
    order: { date: 'ASC', time: 'ASC', createdAt: 'ASC' },
  });
  const dayMarks = await manager.find(LogDay, {
    ...mine,
    order: { date: 'ASC' },
  });
  const importedDays = await manager.find(ImportedDay, {
    ...mine,
    order: { date: 'ASC' },
  });
  const dashboard = await manager.findOne(Dashboard, mine);

  return {
    app: 'LiftBig Macros',
    format: FORMAT,
    exportedAt: new Date().toISOString(),
    account: { id, email, emailVerifiedAt, createdAt },
    bodyData: bodyData && withoutOwner(bodyData),
    goals: goals.map(withoutOwner),
    dailyTargets: dailyTargets.map(withoutOwner),
    checkIns: checkIns.map(withoutOwner),
    nutrientTargets: nutrientTargets.map(withoutOwner),
    weighIns: weighIns.map(withoutOwner),
    foods: foods.map(withoutOwner),
    recipes: recipes.map(withoutOwner),
    logEntries: logEntries.map(withoutOwner),
    // Days marked partly logged, or no longer
    dayMarks: dayMarks.map(withoutOwner),
    importedDays: importedDays.map(withoutOwner),
    dashboard: dashboard && withoutOwner(dashboard),
    sessions,
    emailCodes,
  };
}

@Injectable()
export class AccountExportService {
  constructor(private readonly dataSource: DataSource) {}

  /** As of one moment, whatever is saved while the tables are read */
  export(userId: string): Promise<AccountExport> {
    return this.dataSource.transaction('REPEATABLE READ', (manager) =>
      read(manager, userId),
    );
  }
}
