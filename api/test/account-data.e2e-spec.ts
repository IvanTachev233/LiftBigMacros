import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { BodyData } from '../src/body-data/body-data.entity';
import { CheckIn, CheckInAnswer } from '../src/check-ins/check-in.entity';
import { Dashboard } from '../src/dashboard/dashboard.entity';
import { ActivityLevel, Sex } from '../src/expenditure/starting-expenditure';
import { ImportedDay } from '../src/food-log/imported-day.entity';
import { DailyTarget } from '../src/goals/daily-target.entity';
import { Goal } from '../src/goals/goal.entity';
import { GoalKind, MacroStyle, WarningLine } from '../src/goals/targets';
import { NutrientTargetKind } from '../src/nutrient-targets/default-targets';
import { NutrientTarget } from '../src/nutrient-targets/nutrient-target.entity';
import { AccountExport } from '../src/users/account-export.service';
import {
  Api,
  apiFor,
  BAR,
  createFood,
  createRecipe,
  porridgeOf,
  refused,
  untilOneWaits,
} from './api-call';
import { createE2eApp, E2eUser, registerAndLogin } from './e2e-app';

const DAY = '2026-12-01';

// Every table that holds something of a user: which of its rows are theirs, and
// where those are in the export
const OWN = '"userId" = $1';
const TABLES: Record<
  string,
  [mine: string, rows: (e: AccountExport) => object[]]
> = {
  user: ['"id" = $1', (e) => [e.account]],
  auth_session: [OWN, (e) => e.sessions],
  email_code: [OWN, (e) => e.emailCodes],
  body_data: [OWN, (e) => (e.bodyData ? [e.bodyData] : [])],
  weigh_in: [OWN, (e) => e.weighIns],
  own_food: [OWN, (e) => e.foods],
  own_food_serving: [
    '"foodId" IN (SELECT "id" FROM "own_food" WHERE "userId" = $1)',
    (e) => e.foods.flatMap(({ servings }) => servings),
  ],
  recipe: [OWN, (e) => e.recipes],
  recipe_ingredient: [
    '"recipeId" IN (SELECT "id" FROM "recipe" WHERE "userId" = $1)',
    (e) => e.recipes.flatMap(({ ingredients }) => ingredients),
  ],
  log_entry: [OWN, (e) => e.logEntries],
  log_day: [OWN, (e) => e.dayMarks],
  imported_day: [OWN, (e) => e.importedDays],
  goal: [OWN, (e) => e.goals],
  daily_target: [OWN, (e) => e.dailyTargets],
  check_in: [OWN, (e) => e.checkIns],
  nutrient_target: [OWN, (e) => e.nutrientTargets],
  dashboard: [OWN, (e) => (e.dashboard ? [e.dashboard] : [])],
};

// Taking the data out and deleting the account, through HTTP and the real
// database. A new table fails here until it is in the list above.
describe('The data of an account (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let user: E2eUser;
  let other: E2eUser;
  let api: Api;

  const count = async (table: string, mine: string, userId: string) => {
    const [{ n }] = await dataSource.query<{ n: number }[]>(
      `SELECT count(*)::int AS n FROM "${table}" WHERE ${mine}`,
      [userId],
    );
    return n;
  };
  const counts = async (userId: string) => {
    const found: Record<string, number> = {};
    for (const [table, [mine]] of Object.entries(TABLES)) {
      found[table] = await count(table, mine, userId);
    }
    return found;
  };
  const exported = async (as = api) =>
    (await as.get('/users/me/export').expect(200)).body as AccountExport;

  // At least one row in every table
  const fill = async (owner: E2eUser) => {
    const as = apiFor(app, owner);
    const oats = await createFood(as);
    const bar = await createFood(as, BAR);
    const porridge = await createRecipe(as, porridgeOf(oats, bar));
    const at = { date: DAY, time: '08:00' };
    await as
      .post('/log-entries/food', { ...at, foodId: oats.id, grams: 50 })
      .expect(201);
    await as
      .post('/log-entries/recipe', {
        ...at,
        recipeId: porridge.id,
        servingCount: 1,
      })
      .expect(201);
    await as.put(`/days/${DAY}/partly-logged`, { partlyLogged: true });
    await as.put(`/weigh-ins/${DAY}`, { weightKg: 80 });
    const { manager } = dataSource;
    const userId = owner.id;
    await manager.save(BodyData, {
      userId,
      sex: Sex.FEMALE,
      yearOfBirth: 1990,
      heightCm: 170,
      activityLevel: ActivityLevel.LIGHTLY_ACTIVE,
    });
    await manager.save(ImportedDay, {
      userId,
      date: '2026-11-30',
      kcal: 2000,
      proteinG: null,
      fatG: null,
      carbsG: null,
      partlyLogged: false,
    });
    await manager.save(Goal, {
      userId,
      startsOn: DAY,
      since: DAY,
      kind: GoalKind.LOSE,
      targetWeightKg: 75,
      speedKgPerWeek: 0.5,
      macroStyle: MacroStyle.HIGH_CARB,
      proteinGPerKg: null,
      fatPercent: null,
      acceptedLines: [Object.values(WarningLine)[0]],
    });
    await manager.save(DailyTarget, {
      userId,
      startsOn: DAY,
      kcal: 2200,
      proteinG: 160,
      fatG: 50,
      carbsG: 280,
    });
    await manager.save(CheckIn, {
      userId,
      weekStartsOn: '2026-11-30',
      answer: CheckInAnswer.ACCEPTED,
    });
    await manager.save(NutrientTarget, {
      userId,
      nutrient: 'fibreG',
      kind: NutrientTargetKind.NONE,
      amount: null,
    });
    await manager.save(Dashboard, { userId, groups: [] });
  };

  beforeAll(async () => {
    app = await createE2eApp();
    dataSource = app.get(DataSource);
  });

  beforeEach(async () => {
    user = await registerAndLogin(app);
    other = await registerAndLogin(app);
    api = apiFor(app, user);
    await fill(user);
    await fill(other);
  });

  afterAll(async () => {
    await app.close();
  });

  it('knows every table that holds something of a user', () => {
    const tables = dataSource.entityMetadatas.map(({ tableName }) => tableName);
    // The products are the same for everyone
    expect(tables.filter((table) => table !== 'product').sort()).toEqual(
      Object.keys(TABLES).sort(),
    );
  });

  describe('the export', () => {
    it("holds every row of the user's in every table, and none of anyone else's", async () => {
      const data = await exported();
      const rows = Object.fromEntries(
        Object.entries(TABLES).map(([table, [, of]]) => [table, of(data)]),
      );
      const sizes = Object.fromEntries(
        Object.entries(rows).map(([table, found]) => [table, found.length]),
      );
      expect(sizes).toEqual(await counts(user.id));
      expect(Object.values(sizes)).not.toContain(0);

      for (const [table, [mine]] of Object.entries(TABLES)) {
        const ids = rows[table].flatMap((row) => ('id' in row ? [row.id] : []));
        if (ids.length === 0) continue;
        const own = await dataSource.query<{ id: string }[]>(
          `SELECT "id" FROM "${table}" WHERE ${mine}`,
          [user.id],
        );
        expect(ids.sort()).toEqual(own.map(({ id }) => id).sort());
      }
      const text = JSON.stringify(data);
      expect(text).toContain(user.email);
      expect(text).not.toContain(other.email);
      expect(text).not.toContain(other.id);
    });

    it('has the values as they were entered', async () => {
      const data = await exported();
      expect(data.account).toMatchObject({ id: user.id, email: user.email });
      expect(data.weighIns).toMatchObject([
        { date: DAY, weightKg: 80, imported: false },
      ]);
      expect(data.dayMarks).toMatchObject([{ date: DAY, partlyLogged: true }]);
      expect(data.foods.map(({ name }) => name)).toEqual([
        'Oats',
        'Protein bar',
      ]);
      expect(data.foods[1].servings).toMatchObject([
        { name: 'Bar', grams: 28 },
        { name: 'Box of 6', grams: 168 },
      ]);
      expect(data.recipes[0]).toMatchObject({
        name: 'Porridge',
        servings: 3,
        ingredients: [
          { name: 'Oats', grams: 80 },
          { name: 'Protein bar', grams: 50 },
        ],
      });
      expect(data.logEntries).toMatchObject([
        { date: DAY, time: '08:00', kind: 'FOOD', name: 'Oats', grams: 50 },
        { kind: 'RECIPE', name: 'Porridge', servingCount: 1 },
      ]);
      expect(data.goals[0].acceptedLines).toHaveLength(1);
      expect(Date.now() - Date.parse(data.exportedAt)).toBeLessThan(60_000);
    });

    it('has no password, code or token, not even their hashes', async () => {
      const text = JSON.stringify(await exported());
      expect(text).not.toMatch(/hash/i);
      const [{ passwordHash }] = await dataSource.query<
        { passwordHash: string }[]
      >('SELECT "passwordHash" FROM "user" WHERE "id" = $1', [user.id]);
      expect(text).not.toContain(passwordHash);
    });

    it('is empty but for the account when nothing was entered', async () => {
      const data = await exported(apiFor(app, await registerAndLogin(app)));
      expect(data).toMatchObject({
        bodyData: null,
        weighIns: [],
        foods: [],
        recipes: [],
        logEntries: [],
        dashboard: null,
      });
    });

    it('is not kept by a browser or a proxy, and needs a session', async () => {
      const res = await api.get('/users/me/export').expect(200);
      expect(res.headers['cache-control']).toBe('no-store');
      await request(app.getHttpServer())
        .get('/api/users/me/export')
        .expect(401);
    });
  });

  describe('deleting the account', () => {
    const remove = (email: unknown = user.email) =>
      api.delete('/users/me', { email });

    it("leaves no row of the user's, and all of everyone else's", async () => {
      const others = await counts(other.id);
      const foods = await dataSource.query<{ id: string }[]>(
        'SELECT "id" FROM "own_food" WHERE "userId" = $1',
        [user.id],
      );
      await remove().expect(204);
      const left = await counts(user.id);
      expect(new Set(Object.values(left))).toEqual(new Set([0]));
      // Counted through the food above, so these would not show there
      expect(
        await count(
          'own_food_serving',
          '"foodId" = ANY($1::uuid[])',
          `{${foods.map(({ id }) => id).join()}}`,
        ),
      ).toBe(0);
      expect(await counts(other.id)).toEqual(others);
    });

    it('ends every session', async () => {
      const second = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: user.email, password: user.password })
        .expect(200);
      await remove().expect(204);
      await api.get('/users/me').expect(401);
      for (const refresh_token of [
        user.refreshToken,
        (second.body as { refresh_token: string }).refresh_token,
      ]) {
        await request(app.getHttpServer())
          .post('/api/auth/refresh')
          .send({ refresh_token })
          .expect(401);
      }
      await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: user.email, password: user.password })
        .expect(401);
    });

    it('frees the address', async () => {
      await remove().expect(204);
      await request(app.getHttpServer())
        .post('/api/auth/register')
        .send({ email: user.email, password: 'Secret-1' })
        .expect(201);
    });

    it("takes the address in capitals too, but no one else's and nothing", async () => {
      expect(await refused(remove(other.email))).toBe(
        'This is not the email of this account',
      );
      await remove('').expect(400);
      await remove(null).expect(400);
      await api.get('/users/me').expect(200);
      await remove(` ${user.email.toUpperCase()} `).expect(204);
    });

    it('goes through when a food is being logged at the same moment', async () => {
      const [{ id }] = await dataSource.query<{ id: string }[]>(
        `SELECT "id" FROM "own_food" WHERE "userId" = $1 LIMIT 1`,
        [user.id],
      );
      const runner = dataSource.createQueryRunner();
      try {
        // As logging a food does: it holds the food, then adds a row that
        // needs the user, whom the deletion holds while it waits for the food
        await runner.startTransaction();
        await runner.query(
          'SELECT 1 FROM "own_food" WHERE "id" = $1 FOR SHARE',
          [id],
        );
        const answer = remove().then((res) => res);
        await untilOneWaits(dataSource);
        // One of the two is refused by the database
        await runner
          .query(
            `INSERT INTO "weigh_in" ("userId", "date", "weightKg")
             VALUES ($1, '2026-12-02', 80)`,
            [user.id],
          )
          .then(() => runner.commitTransaction())
          .catch(() => runner.rollbackTransaction());
        expect((await answer).status).toBe(204);
      } finally {
        if (runner.isTransactionActive) await runner.rollbackTransaction();
        await runner.release();
      }
      expect(new Set(Object.values(await counts(user.id)))).toEqual(
        new Set([0]),
      );
    });

    it('needs a session', async () => {
      await request(app.getHttpServer())
        .delete('/api/users/me')
        .send({ email: user.email })
        .expect(401);
    });
  });
});
