import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { addDays } from '../src/expenditure/day';
import {
  answerAfter,
  Api,
  apiFor,
  BAR,
  CopyBody,
  createFood,
  createRecipe,
  DayBody,
  EntryBody,
  FoodBody,
  messageOf,
  OATS,
  porridgeOf,
  RecipeBody,
  refused,
} from './api-call';
import { createE2eApp, E2eUser, registerAndLogin } from './e2e-app';

const FROM = '2026-03-01';
const TO = '2026-03-10';
const NO_COPY = 'There is no such copy';
const NO_ENTRY = 'There is no such entry';
const EMPTY_DAY = 'This day has no entries to copy';
const TOO_MANY = 'A copy makes at most 10000 entries';

const datesFrom = (first: string, count: number) =>
  Array.from({ length: count }, (_, i) => addDays(first, i));

// What a copy shares with the entry it was made from
const shown = ({ entries }: Pick<DayBody, 'entries'>) =>
  entries.map((entry) => ({ ...entry, id: null, date: null }));

// Copies and undoing them, through HTTP and the real database
describe('Log copies (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let user: E2eUser;
  let api: Api;

  const day = async (date: string, as = api) =>
    (await as.get(`/days/${date}`).expect(200)).body as DayBody;
  const log = async (kind: string, body: object, as = api) =>
    (
      await as
        .post(`/log-entries/${kind}`, { date: FROM, time: '08:30', ...body })
        .expect(201)
    ).body as EntryBody;
  const quickAdd = (kcal: number, changes: object = {}, as = api) =>
    log('quick-add', { kcal, time: '12:00', ...changes }, as);
  const copy = async (body: object, as = api) =>
    (await as.post('/log-copies', body).expect(201)).body as CopyBody;
  const undo = (id: string, as = api) => as.delete(`/log-copies/${id}`);
  const kcalOf = async (date: string) =>
    (await day(date)).entries.map((entry) => entry.kcal);

  // Everything a copy takes over, straight from the table
  const copiedColumns = async (date: string) => {
    const rows: Record<string, unknown>[] = await dataSource.query(
      `SELECT * FROM "log_entry" WHERE "userId" = $1 AND "date" = $2
       ORDER BY "time", "createdAt", "id"`,
      [user.id, date],
    );
    return rows.map((row) => {
      for (const own of ['id', 'date', 'createdAt', 'copyId']) {
        expect(row).toHaveProperty(own);
        delete row[own];
      }
      return row;
    });
  };
  const entryCount = async () => {
    const rows: { count: number }[] = await dataSource.query(
      `SELECT COUNT(*)::int AS "count" FROM "log_entry" WHERE "userId" = $1`,
      [user.id],
    );
    return rows[0].count;
  };
  const insertQuickAdds = async (count: number): Promise<string[]> => {
    const rows: { id: string }[] = await dataSource.query(
      `INSERT INTO "log_entry" ("userId", "date", "time", "kind", "kcal")
       SELECT $1, $2, '12:00', 'QUICK_ADD', 1 FROM generate_series(1, $3)
       RETURNING "id"`,
      [user.id, FROM, count],
    );
    return rows.map((row) => row.id);
  };

  beforeAll(async () => {
    app = await createE2eApp();
    dataSource = app.get(DataSource);
  });

  beforeEach(async () => {
    user = await registerAndLogin(app);
    api = apiFor(app, user);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('a copy', () => {
    it('adds to the target days, which keep what they had', async () => {
      const lunch = await quickAdd(500);
      const dinner = await quickAdd(700, { time: '19:00' });
      const there = await quickAdd(250, { date: TO, time: '15:00' });

      const made = await copy({ dates: [TO], entryIds: [lunch.id, dinner.id] });

      expect(made).toEqual({ id: expect.any(String) as string, entries: 2 });
      const { entries, totals } = await day(TO);
      expect(entries.map((e) => [e.time, e.kcal])).toEqual([
        ['12:00', 500],
        ['15:00', 250],
        ['19:00', 700],
      ]);
      expect(entries).toContainEqual(there);
      expect(totals.kcal).toBe(1450);
      expect((await day(FROM)).entries).toEqual([lunch, dinner]);
    });

    it('takes only the chosen entries, from any days', async () => {
      const lunch = await quickAdd(1);
      await quickAdd(2);
      const other = await quickAdd(3, { date: '2026-02-27', time: '09:00' });

      // Ids can be sent in capitals
      const entryIds = [lunch.id.toUpperCase(), other.id];
      await copy({ dates: [TO], entryIds });

      expect(await kcalOf(TO)).toEqual([3, 1]);
    });

    it('to five dates makes five sets, past and future', async () => {
      await quickAdd(1);
      await quickAdd(2, { time: '19:00' });
      const source = await day(FROM);
      const dates = [
        '2020-02-29',
        '2026-02-28',
        '2026-03-02',
        '2026-12-31',
        '2030-01-01',
      ];

      expect(await copy({ dates, fromDate: FROM })).toMatchObject({
        entries: 10,
      });

      const ids = new Set(source.entries.map((entry) => entry.id));
      for (const date of dates) {
        const target = await day(date);
        expect(shown(target)).toEqual(shown(source));
        for (const entry of target.entries) {
          expect(entry.date).toBe(date);
          ids.add(entry.id);
        }
      }
      expect(ids.size).toBe(12);
      expect(await day(FROM)).toEqual(source);
    });

    it('can go to the day it is taken from, among others', async () => {
      await quickAdd(1);
      await quickAdd(2);

      await copy({ dates: [FROM, TO], fromDate: FROM });

      expect(await kcalOf(FROM)).toEqual([1, 2, 1, 2]);
      expect(await kcalOf(TO)).toEqual([1, 2]);
    });

    it('comes after what the day has at the same time, in the order added', async () => {
      const kcals = [6, 1, 5, 2, 4, 3];
      for (const kcal of kcals) await quickAdd(kcal);
      await quickAdd(99, { date: TO });
      const { entries } = await day(FROM);
      const backwards = entries.map((entry) => entry.id).reverse();

      await copy({ dates: ['2026-03-11', TO], entryIds: backwards });
      await copy({ dates: [TO], fromDate: '2026-03-11' });
      await quickAdd(98, { date: TO });

      expect(await kcalOf(TO)).toEqual([99, ...kcals, ...kcals, 98]);
    });

    it('does not mark the day as partly logged', async () => {
      await quickAdd(1);
      await api
        .put(`/days/${FROM}/partly-logged`, { partlyLogged: true })
        .expect(200);

      await copy({ dates: [TO], fromDate: FROM });

      expect((await day(TO)).partlyLogged).toBe(false);
    });

    it('is no longer tied to the entry it was made from', async () => {
      const original = await quickAdd(1);
      const { id } = await copy({ dates: [TO], fromDate: FROM });
      const [copied] = (await day(TO)).entries;

      await api
        .patch(`/log-entries/${copied.id}`, { quickAdd: { kcal: 2 } })
        .expect(200);
      expect((await day(FROM)).entries).toEqual([original]);
      await api.delete(`/log-entries/${original.id}`).expect(204);
      expect(await kcalOf(TO)).toEqual([2]);

      // Changed since, but still made by the copy
      await undo(id).expect(204);
      expect(await kcalOf(TO)).toEqual([]);
    });
  });

  describe('a copy of every kind of entry', () => {
    let oats: FoodBody;
    let bar: FoodBody;
    let porridge: RecipeBody;

    beforeEach(async () => {
      oats = await createFood(api, OATS);
      bar = await createFood(api, BAR);
      porridge = await createRecipe(api, porridgeOf(oats, bar));
      const recipeId = porridge.id;
      await log('food', { foodId: oats.id, grams: 45.5 });
      await log('food', {
        foodId: bar.id,
        servingId: bar.servings[0].id,
        servingCount: 0.33,
      });
      await log('recipe', { recipeId, servingCount: 1 });
      await log('recipe', { recipeId, grams: 100 });
      await quickAdd(250);
      await quickAdd(812.5, { name: 'Pub lunch', proteinG: 40.2, fatG: 0 });
    });

    const expectFaithfulCopy = async () => {
      const source = await day(FROM);
      const { entries } = await copy({ dates: [TO], fromDate: FROM });
      expect(entries).toBe(6);
      const target = await day(TO);
      expect(shown(target)).toEqual(shown(source));
      expect(target.totals).toEqual(source.totals);
      expect(await copiedColumns(TO)).toEqual(await copiedColumns(FROM));
    };

    it('has all its values', async () => {
      await expectFaithfulCopy();
    });

    it.each(['edited', 'deleted'])(
      "has the entry's values when the food and recipe were %s",
      async (what) => {
        const before = await day(FROM);
        if (what === 'edited') {
          await api.put(`/foods/${oats.id}`, BAR).expect(200);
          await api.put(`/foods/${bar.id}`, OATS).expect(200);
          const changes = { name: 'Oats', servings: 1, cookedGrams: null };
          await api
            .put(`/recipes/${porridge.id}`, {
              ...porridgeOf(oats, bar),
              ...changes,
            })
            .expect(200);
        } else {
          for (const path of [
            `/recipes/${porridge.id}`,
            `/foods/${oats.id}`,
            `/foods/${bar.id}`,
          ]) {
            await api.delete(path).expect(204);
          }
        }

        await expectFaithfulCopy();
        expect((await day(TO)).totals).toEqual(before.totals);
      },
    );
  });

  it('counts as logging a food in the recent and frequent lists', async () => {
    const oats = await createFood(api, OATS);
    const bar = await createFood(api, BAR);
    const { id: entryId } = await log('food', { foodId: oats.id, grams: 50 });
    await log('food', { foodId: bar.id, grams: 50 });
    const first = async () => {
      const lists = ['recent', 'frequent'].map(async (list) => {
        const res = await api.get(`/foods/${list}`).expect(200);
        return (res.body as FoodBody[])[0].name;
      });
      return Promise.all(lists);
    };
    expect(await first()).toEqual([BAR.name, BAR.name]);

    const { id } = await copy({ dates: [TO], entryIds: [entryId] });
    expect(await first()).toEqual([OATS.name, OATS.name]);

    await undo(id).expect(204);
    expect(await first()).toEqual([BAR.name, BAR.name]);
  });

  describe('undo', () => {
    it('removes exactly what the copy made', async () => {
      await quickAdd(1);
      await quickAdd(2, { date: TO });
      const { id } = await copy({ dates: [FROM, TO], fromDate: FROM });
      const again = await copy({ dates: [TO], fromDate: FROM });
      await quickAdd(3, { date: TO });
      expect(await kcalOf(TO)).toEqual([2, 1, 1, 1, 3]);

      await undo(id.toUpperCase()).expect(204);

      expect(await kcalOf(FROM)).toEqual([1]);
      // The second copy took both entries the first day then had
      expect(await kcalOf(TO)).toEqual([2, 1, 1, 3]);
      await undo(again.id).expect(204);
      expect(await kcalOf(TO)).toEqual([2, 3]);
    });

    it('leaves a copy of a copied entry, which has its own', async () => {
      await quickAdd(1);
      const first = await copy({ dates: [TO], fromDate: FROM });
      const second = await copy({ dates: ['2026-03-11'], fromDate: TO });

      await undo(first.id).expect(204);
      expect(await kcalOf(TO)).toEqual([]);
      expect(await kcalOf('2026-03-11')).toEqual([1]);

      await undo(second.id).expect(204);
      expect(await kcalOf('2026-03-11')).toEqual([]);
      expect(await kcalOf(FROM)).toEqual([1]);
    });

    it('removes what is left when some was deleted', async () => {
      await quickAdd(1);
      await quickAdd(2);
      const { id } = await copy({ dates: [TO], fromDate: FROM });
      const [first] = (await day(TO)).entries;
      await api.delete(`/log-entries/${first.id}`).expect(204);

      await undo(id).expect(204);

      expect(await kcalOf(TO)).toEqual([]);
    });

    it('is a 404 the second time, and for an unknown copy', async () => {
      await quickAdd(1);
      const { id } = await copy({ dates: [TO], fromDate: FROM });
      await undo(id).expect(204);
      for (const gone of [id, randomUUID()]) {
        expect(await refused(undo(gone), 404)).toBe(NO_COPY);
      }
      await undo('yesterday').expect(400);
    });
  });

  describe('a refused copy adds nothing:', () => {
    let entry: EntryBody;

    beforeEach(async () => {
      entry = await quickAdd(1);
    });

    afterEach(async () => {
      expect(await entryCount()).toBe(1);
    });

    const post = (body: object) => api.post('/log-copies', body);

    it('an unknown entry, also next to a known one', async () => {
      const entryIds = [entry.id, randomUUID()];
      expect(await refused(post({ dates: [TO], entryIds }), 404)).toBe(
        NO_ENTRY,
      );
    });

    it('a day without entries', async () => {
      const body = { dates: [FROM], fromDate: TO };
      expect(await refused(post(body), 400)).toBe(EMPTY_DAY);
    });

    it('wrong values', async () => {
      const entryIds = [entry.id];
      for (const body of [
        {},
        { dates: [TO] },
        { dates: [TO], entryIds, fromDate: FROM },
        { dates: [TO, TO], entryIds },
        { dates: ['2026-02-30'], entryIds },
        { dates: [TO], entryIds: ['lunch'] },
      ]) {
        await post(body).expect(400);
      }
    });
  });

  describe('the largest copy', () => {
    it('makes 10,000 entries, and is undone whole', async () => {
      const entryIds = await insertQuickAdds(500);
      const dates = datesFrom(TO, 20);

      const { id, entries } = await copy({ dates, entryIds });

      expect(entries).toBe(10_000);
      expect(await entryCount()).toBe(10_500);
      expect((await day(dates[19])).entries).toHaveLength(500);
      await undo(id).expect(204);
      expect(await entryCount()).toBe(500);
    });

    it('does not make 10,001', async () => {
      await insertQuickAdds(73);
      const body = { dates: datesFrom(TO, 137), fromDate: FROM };
      expect(await refused(api.post('/log-copies', body), 400)).toBe(TOO_MANY);
      expect(await entryCount()).toBe(73);
    });

    it('goes to 366 days', async () => {
      const { id: entryId } = await quickAdd(1);
      const dates = datesFrom(TO, 366);
      const made = await copy({ dates, entryIds: [entryId] });
      expect(made.entries).toBe(366);
      expect(await kcalOf(dates[365])).toEqual([1]);
    });
  });

  describe('while a food or recipe is being deleted', () => {
    const SOURCES = ['food', 'recipe'];
    let path: string;
    let id: string;
    let entry: EntryBody;

    const setUp = async (what: string) => {
      const food = await createFood(api, OATS);
      if (what === 'food') {
        id = food.id;
        entry = await log('food', { foodId: id, grams: 100 });
      } else {
        id = (await createRecipe(api, porridgeOf(food, food))).id;
        entry = await log('recipe', { recipeId: id, servingCount: 1 });
      }
      path = `/${what}s/${id}`;
    };
    const table = (what: string) => (what === 'food' ? 'own_food' : 'recipe');

    it.each(SOURCES)('a copy has no link to the %s', async (what) => {
      await setUp(what);

      const res = await answerAfter(
        app,
        `DELETE FROM "${table(what)}" WHERE "id" = $1`,
        id,
        api.post('/log-copies', { dates: [TO], entryIds: [entry.id] }),
      );

      expect(res.status).toBe(201);
      expect(shown(await day(TO))).toEqual([
        { ...entry, id: null, date: null, foodId: null, recipeId: null },
      ]);
    });

    // The deletion holds the row and has yet to clear its entries. An undo
    // that had deleted one of them before it waited would be in a deadlock
    it.each(SOURCES)('an undo waits for the %s', async (what) => {
      await setUp(what);
      const made = await copy({ dates: [TO], fromDate: FROM });

      const res = await answerAfter(
        app,
        `SELECT 1 FROM "${table(what)}" WHERE "id" = $1 FOR UPDATE`,
        id,
        undo(made.id),
        `DELETE FROM "${table(what)}" WHERE "id" = $1`,
      );

      expect(res.status).toBe(204);
      expect(await kcalOf(TO)).toEqual([]);
      expect(await kcalOf(FROM)).toEqual([entry.kcal]);
    });

    it.each(SOURCES)('all of it goes through for a %s', async (what) => {
      for (let round = 0; round < 5; round++) {
        await setUp(what);
        const dates = datesFrom(TO, 20);
        const body = { dates, entryIds: [entry.id] };
        const made = await copy(body);

        const answers = await Promise.all([
          api.post('/log-copies', body),
          undo(made.id),
          api.delete(path),
          api.post('/log-copies', body),
        ]);

        expect(answers.map((res) => res.status)).toEqual([201, 204, 204, 201]);
        const left = (await day(dates[19])).entries;
        expect(left).toHaveLength(2 * (round + 1));
        for (const { foodId, recipeId, kcal } of left) {
          expect([foodId, recipeId, kcal]).toEqual([null, null, entry.kcal]);
        }
      }
    });
  });

  describe('a copy that has found its entries', () => {
    const lockOf = (table: string, rows: string) =>
      `SELECT 1 FROM "${table}" WHERE "userId" = $1
       ORDER BY "id" ${rows} FOR UPDATE`;

    it('makes none when one of them is deleted before it goes on', async () => {
      const food = await createFood(api, OATS);
      await log('food', { foodId: food.id, grams: 100 });
      await quickAdd(1);

      const res = await answerAfter(
        app,
        'SELECT 1 FROM "own_food" WHERE "id" = $1 FOR UPDATE',
        food.id,
        api.post('/log-copies', { dates: [TO], fromDate: FROM }),
        'DELETE FROM "log_entry" WHERE "foodId" = $1',
      );

      expect(res.status).toBe(404);
      expect(messageOf(res)).toBe(NO_ENTRY);
      expect(await kcalOf(TO)).toEqual([]);
    });

    it('comes after an entry added while it waited', async () => {
      const food = await createFood(api, OATS);
      const { kcal } = await log('food', { foodId: food.id, grams: 100 });

      const res = await answerAfter(
        app,
        'SELECT 1 FROM "own_food" WHERE "id" = $1 FOR UPDATE',
        food.id,
        api.post('/log-copies', { dates: [TO], fromDate: FROM }),
        `INSERT INTO "log_entry"
           ("userId", "date", "time", "kind", "kcal", "createdAt")
         SELECT "userId", '${TO}', '08:30', 'QUICK_ADD', 1, clock_timestamp()
         FROM "own_food" WHERE "id" = $1`,
      );

      expect(res.status).toBe(201);
      expect(await kcalOf(TO)).toEqual([1, kcal]);
    });

    // Another request holds the first row and goes on to the rest in this
    // order. A copy that held one of those by now would be in a deadlock
    it.each([
      [
        'foods by id, then recipes',
        lockOf('own_food', 'LIMIT 1'),
        [lockOf('own_food', 'OFFSET 1'), lockOf('recipe', '')],
      ],
      [
        'recipes by id',
        lockOf('recipe', 'LIMIT 1'),
        [lockOf('recipe', 'OFFSET 1')],
      ],
    ])('locks %s', async (_, first, rest) => {
      for (let i = 0; i < 5; i++) {
        const food = await createFood(api, OATS);
        const { id } = await createRecipe(api, porridgeOf(food, food));
        await log('food', { foodId: food.id, grams: 100 });
        await log('recipe', { recipeId: id, servingCount: 1 });
      }

      const res = await answerAfter(
        app,
        first,
        user.id,
        api.post('/log-copies', { dates: [TO], fromDate: FROM }),
        ...rest,
      );

      expect(res.status).toBe(201);
      expect(await kcalOf(TO)).toEqual(await kcalOf(FROM));
    });
  });

  it('two undos at once remove it once', async () => {
    await quickAdd(1);
    const { id } = await copy({ dates: datesFrom(TO, 50), fromDate: FROM });
    const answers = await Promise.all([undo(id), undo(id)]);
    expect(answers.map((res) => res.status).sort()).toEqual([204, 404]);
    expect(await entryCount()).toBe(1);
  });

  describe('two users', () => {
    let otherApi: Api;
    let theirs: EntryBody;

    beforeEach(async () => {
      otherApi = apiFor(app, await registerAndLogin(app));
      theirs = await quickAdd(1, {}, otherApi);
    });

    it("cannot copy each other's entries or days", async () => {
      const mine = await quickAdd(2);
      const post = (body: object) =>
        api.post('/log-copies', { dates: [TO], ...body });

      for (const entryIds of [[theirs.id], [mine.id, theirs.id]]) {
        expect(await refused(post({ entryIds }), 404)).toBe(NO_ENTRY);
      }
      await copy({ dates: [TO], fromDate: FROM });
      expect(await kcalOf(TO)).toEqual([2]);
      expect((await day(TO, otherApi)).entries).toEqual([]);
      await copy({ dates: ['2026-03-11'], fromDate: FROM }, otherApi);
      expect(await refused(post({ fromDate: '2026-03-11' }), 400)).toBe(
        EMPTY_DAY,
      );
    });

    it("cannot undo each other's copies", async () => {
      const { id } = await copy({ dates: [TO], fromDate: FROM }, otherApi);
      expect(await refused(undo(id), 404)).toBe(NO_COPY);
      expect((await day(TO, otherApi)).entries).toHaveLength(1);
    });
  });

  it('needs a signed-in user', async () => {
    const server = app.getHttpServer();
    await request(server).post('/api/log-copies').expect(401);
    await request(server).delete(`/api/log-copies/${randomUUID()}`).expect(401);
  });
});
