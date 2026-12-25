import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import {
  answerAfter,
  Api,
  apiFor,
  BAR,
  createFood,
  DayBody,
  EntryBody,
  FoodBody,
  messageOf,
  NOTHING,
  OATS,
} from './api-call';
import { createE2eApp, E2eUser, registerAndLogin } from './e2e-app';

const DATE = '2026-03-01';

// Log entries and days through HTTP and the real database
describe('Food log (e2e)', () => {
  let app: INestApplication<App>;
  let user: E2eUser;
  let api: Api;

  const day = async (date = DATE, as = api) =>
    (await as.get(`/days/${date}`).expect(200)).body as DayBody;
  const logFood = async (amount: object, as = api) =>
    (
      await as
        .post('/log-entries/food', { date: DATE, time: '08:30', ...amount })
        .expect(201)
    ).body as EntryBody;
  const quickAdd = async (values: object, as = api) =>
    (
      await as
        .post('/log-entries/quick-add', {
          date: DATE,
          time: '12:00',
          ...values,
        })
        .expect(201)
    ).body as EntryBody;
  const change = async (id: string, changes: object) =>
    (await api.patch(`/log-entries/${id}`, changes).expect(200))
      .body as EntryBody;

  beforeAll(async () => {
    app = await createE2eApp();
  });

  beforeEach(async () => {
    user = await registerAndLogin(app);
    api = apiFor(app, user);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('logging a food', () => {
    it('by grams copies its name and works out its values', async () => {
      const food = await createFood(api, OATS);

      const entry = await logFood({ foodId: food.id, grams: 45.5 });

      expect(entry).toEqual({
        id: expect.any(String) as string,
        date: DATE,
        time: '08:30',
        kind: 'FOOD',
        name: 'Oats',
        foodId: food.id,
        grams: 45.5,
        serving: null,
        recipeId: null,
        recipe: null,
        kcal: 168.4,
        proteinG: 5.9,
        fatG: 3.2,
        carbsG: 27.3,
      });
      expect((await day()).entries).toEqual([entry]);
    });

    it('by servings has exactly the values typed for one', async () => {
      const food = await createFood(api, BAR);
      const [bar] = food.servings;
      const { grams, ...typed } = BAR.nutrition;

      const one = await logFood({
        foodId: food.id,
        servingId: bar.id,
        servingCount: 1,
      });
      const third = await logFood({
        foodId: food.id,
        servingId: bar.id,
        servingCount: 0.33,
      });

      expect(one).toMatchObject({
        ...typed,
        grams,
        serving: { name: 'Bar', grams, count: 1 },
      });
      expect(third).toMatchObject({
        grams: 9.24,
        serving: { name: 'Bar', grams, count: 0.33 },
        kcal: 37.3,
        proteinG: 3.1,
      });
    });

    it('refuses more than 10 kg in servings', async () => {
      const food = await createFood(api, BAR);
      const res = await api
        .post('/log-entries/food', {
          date: DATE,
          time: '08:30',
          foodId: food.id,
          servingId: food.servings[1].id,
          servingCount: 60,
        })
        .expect(400);
      expect(messageOf(res)).toBe('An entry is at most 10000 g');
    });

    it('refuses an unknown food or serving, or one of another food', async () => {
      const oats = await createFood(api, OATS);
      const bar = await createFood(api, BAR);
      const post = (body: object) =>
        api.post('/log-entries/food', { date: DATE, time: '08:30', ...body });

      const noFood = await post({ foodId: randomUUID(), grams: 5 }).expect(404);
      expect(messageOf(noFood)).toBe('There is no such food');
      for (const servingId of [randomUUID(), bar.servings[0].id]) {
        const res = await post({
          foodId: oats.id,
          servingId,
          servingCount: 1,
        }).expect(404);
        expect(messageOf(res)).toBe('This food has no such serving');
      }
      expect((await day()).entries).toEqual([]);
    });
  });

  describe('a past day', () => {
    let foodId: string;
    let before: DayBody;

    beforeEach(async () => {
      const food = await createFood(api, BAR);
      foodId = food.id;
      await logFood({
        foodId,
        servingId: food.servings[0].id,
        servingCount: 2,
      });
      await logFood({ foodId, grams: 50, time: '19:00' });
      before = await day();
    });

    it('does not change when the food is edited', async () => {
      await api.put(`/foods/${foodId}`, OATS).expect(200);

      expect(await day()).toEqual(before);
      // New entries have the new values
      expect(await logFood({ foodId, grams: 100 })).toMatchObject({
        name: 'Oats',
        kcal: 370,
      });
    });

    it('keeps everything but the link when the food is deleted', async () => {
      await api.delete(`/foods/${foodId}`).expect(204);

      const after = await day();
      expect(after.totals).toEqual(before.totals);
      expect(after.entries).toEqual(
        before.entries.map((entry) => ({ ...entry, foodId: null })),
      );
    });

    it.each(['edited', 'deleted'])(
      "scales the entry's own copy when the food was %s",
      async (what) => {
        if (what === 'edited')
          await api.put(`/foods/${foodId}`, OATS).expect(200);
        else await api.delete(`/foods/${foodId}`).expect(204);
        const [servings, grams] = before.entries;

        expect(await change(servings.id, { servingCount: 1 })).toMatchObject({
          name: 'Protein bar',
          kcal: 113,
          proteinG: 9.3,
          fatG: 3.1,
          carbsG: 11.7,
          grams: 28,
          serving: { name: 'Bar', grams: 28, count: 1 },
        });
        expect(await change(grams.id, { grams: 28 })).toMatchObject({
          name: 'Protein bar',
          kcal: 113,
          proteinG: 9.3,
          grams: 28,
        });
      },
    );
  });

  describe('quick add', () => {
    it('works with calories only', async () => {
      const entry = await quickAdd({ kcal: 250 });

      expect(entry).toEqual({
        id: expect.any(String) as string,
        date: DATE,
        time: '12:00',
        kind: 'QUICK_ADD',
        name: null,
        foodId: null,
        grams: null,
        serving: null,
        recipeId: null,
        recipe: null,
        kcal: 250,
        proteinG: null,
        fatG: null,
        carbsG: null,
      });
      expect(await day()).toEqual({
        date: DATE,
        partlyLogged: false,
        totals: { kcal: 250, proteinG: 0, fatG: 0, carbsG: 0 },
        entries: [entry],
      });
    });

    it('takes a name and macros', async () => {
      const values = {
        name: 'Pub lunch',
        kcal: 812.5,
        proteinG: 40.2,
        fatG: 30,
        carbsG: 0,
      };
      expect(await quickAdd(values)).toMatchObject(values);
    });
  });

  describe('a day', () => {
    it('is empty before anything is logged', async () => {
      expect(await day()).toEqual({
        date: DATE,
        partlyLogged: false,
        totals: NOTHING,
        entries: [],
      });
    });

    it('has its entries by time, then in the order they were added', async () => {
      await quickAdd({ kcal: 1, time: '19:00' });
      await quickAdd({ kcal: 2, time: '07:05' });
      await quickAdd({ kcal: 3, time: '12:00' });
      await quickAdd({ kcal: 4, time: '07:05' });
      await quickAdd({ kcal: 99, date: '2026-03-02' });

      const { entries } = await day();
      expect(entries.map((e) => [e.time, e.kcal])).toEqual([
        ['07:05', 2],
        ['07:05', 4],
        ['12:00', 3],
        ['19:00', 1],
      ]);
    });

    it('totals what its entries show', async () => {
      const food = await createFood(api, BAR);
      // 40.4, 3.3, 1.1 and 4.2 each time: the totals are of these
      for (let i = 0; i < 3; i++) await logFood({ foodId: food.id, grams: 10 });
      await quickAdd({ kcal: 100.1, proteinG: 0.2 });

      expect((await day()).totals).toEqual({
        kcal: 221.3,
        proteinG: 10.1,
        fatG: 3.3,
        carbsG: 12.6,
      });
    });

    it('can be marked partly logged and unmarked, with entries or without', async () => {
      const mark = async (partlyLogged: boolean) =>
        (
          await api
            .put(`/days/${DATE}/partly-logged`, { partlyLogged })
            .expect(200)
        ).body as unknown;

      expect(await mark(true)).toEqual({ date: DATE, partlyLogged: true });
      expect(await mark(true)).toEqual({ date: DATE, partlyLogged: true });
      expect((await day()).partlyLogged).toBe(true);
      expect((await day('2026-03-02')).partlyLogged).toBe(false);

      await quickAdd({ kcal: 250 });
      expect(await day()).toMatchObject({
        partlyLogged: true,
        totals: { kcal: 250 },
      });

      expect(await mark(false)).toEqual({ date: DATE, partlyLogged: false });
      expect(await day()).toMatchObject({
        partlyLogged: false,
        totals: { kcal: 250 },
      });
    });
  });

  describe('changing an entry', () => {
    it('moves it to another time', async () => {
      const lunch = await quickAdd({ kcal: 1, time: '12:00' });
      await quickAdd({ kcal: 2, time: '13:00' });

      const moved = await change(lunch.id, { time: '14:00' });

      expect(moved).toEqual({ ...lunch, time: '14:00' });
      expect((await day()).entries.map((e) => e.kcal)).toEqual([2, 1]);
    });

    it('gives a food another weight or number of servings', async () => {
      const food = await createFood(api, OATS);
      const entry = await logFood({
        foodId: food.id,
        servingId: food.servings[0].id,
        servingCount: 1,
      });

      expect(await change(entry.id, { servingCount: 2 })).toEqual({
        ...entry,
        grams: 91,
        serving: { name: 'Bowl', grams: 45.5, count: 2 },
        kcal: 336.7,
        proteinG: 11.8,
        fatG: 6.4,
        carbsG: 54.6,
      });
      // Weighed instead: no longer a number of servings
      const weighed = await change(entry.id, { grams: 100 });
      expect(weighed).toMatchObject({ grams: 100, serving: null, kcal: 370 });
      expect((await day()).entries).toEqual([weighed]);
      expect((await day()).totals.kcal).toBe(370);
    });

    it('replaces the values of a quick add', async () => {
      const entry = await quickAdd({ kcal: 250, proteinG: 20, name: 'Shake' });
      expect(
        await change(entry.id, { quickAdd: { kcal: 300, fatG: 5 } }),
      ).toEqual({ ...entry, name: null, kcal: 300, proteinG: null, fatG: 5 });
    });

    it('refuses an amount the entry does not have, and changes nothing', async () => {
      const food = await createFood(api, OATS);
      const weighed = await logFood({ foodId: food.id, grams: 50 });
      const quick = await quickAdd({ kcal: 250 });
      const before = await day();
      const refused = async (id: string, changes: object) =>
        messageOf(await api.patch(`/log-entries/${id}`, changes).expect(400));

      expect(await refused(weighed.id, { servingCount: 2 })).toBe(
        'This entry was not logged by servings',
      );
      expect(await refused(weighed.id, { quickAdd: { kcal: 1 } })).toBe(
        'This entry is not a quick add',
      );
      for (const changes of [{ grams: 5 }, { servingCount: 2 }]) {
        expect(await refused(quick.id, { time: '09:00', ...changes })).toBe(
          'A quick add has no weight or servings',
        );
      }
      expect(await day()).toEqual(before);
    });
  });

  it('deletes an entry', async () => {
    const first = await quickAdd({ kcal: 1 });
    const second = await quickAdd({ kcal: 2 });

    await api.delete(`/log-entries/${first.id}`).expect(204);

    expect(await day()).toMatchObject({
      totals: { kcal: 2 },
      entries: [second],
    });
    await api.delete(`/log-entries/${first.id}`).expect(404);
  });

  describe('requests at the same time', () => {
    it('can all mark the same day', async () => {
      const answers = await Promise.all(
        Array.from({ length: 8 }, () =>
          api.put(`/days/${DATE}/partly-logged`, { partlyLogged: true }),
        ),
      );
      expect(answers.map((res) => res.status)).toEqual(Array(8).fill(200));
      expect((await day()).partlyLogged).toBe(true);
    });

    it.each(['replaced', 'deleted'])(
      'log a food as it was, as it is or not at all while it is %s',
      async (what) => {
        for (let round = 0; round < 5; round++) {
          const food = await createFood(api, BAR);
          const entry = { date: DATE, time: '08:30', foodId: food.id };
          const servings = { servingId: food.servings[0].id, servingCount: 1 };
          const log = (amount: object) =>
            api.post('/log-entries/food', { ...entry, ...amount });

          const [changed, ...logged] = await Promise.all([
            what === 'replaced'
              ? api.put(`/foods/${food.id}`, OATS)
              : api.delete(`/foods/${food.id}`),
            ...Array.from({ length: 4 }, () => log(servings)),
            ...Array.from({ length: 4 }, () => log({ grams: 100 })),
          ]);

          expect(changed.status).toBe(what === 'replaced' ? 200 : 204);
          for (const res of logged) {
            expect([201, 404]).toContain(res.status);
            if (res.status === 404) continue;
            const { name, serving, kcal } = res.body as EntryBody;
            expect([
              ['Protein bar', 'Bar', 113],
              ['Protein bar', undefined, 403.6],
              ['Oats', undefined, 370],
            ]).toContainEqual([name, serving?.name, kcal]);
          }
        }
      },
    );

    // The race the test above only may hit: the entry arrives while the food's
    // deletion is still open, and the deletion then goes through
    it('answer 404, not 500, for a food being deleted', async () => {
      const food = await createFood(api, BAR);
      const res = await answerAfter(
        app,
        'DELETE FROM "own_food" WHERE "id" = $1',
        food.id,
        api.post('/log-entries/food', {
          date: DATE,
          time: '08:30',
          foodId: food.id,
          grams: 28,
        }),
      );
      expect(res.status).toBe(404);
      expect(messageOf(res)).toBe('There is no such food');
    });

    it('replace a food one after the other', async () => {
      const { id } = await createFood(api, OATS);
      const answers = await Promise.all(
        Array.from({ length: 8 }, (_, i) =>
          api.put(`/foods/${id}`, i % 2 ? OATS : BAR),
        ),
      );
      expect(answers.map((res) => res.status)).toEqual(Array(8).fill(200));
      const food = (await api.get(`/foods/${id}`).expect(200)).body as FoodBody;
      const typed = food.name === 'Oats' ? OATS : BAR;
      expect(food.nutrition).toEqual(typed.nutrition);
      expect(food.servings.map(({ name, grams }) => ({ name, grams }))).toEqual(
        typed.servings,
      );
    });
  });

  it('keeps the largest entry by weight, by servings and by count', async () => {
    const food = await createFood(api, {
      name: 'Most of everything',
      nutrition: {
        grams: 5000,
        kcal: 50_000,
        proteinG: 5000,
        fatG: 5000,
        carbsG: 5000,
      },
      servings: [
        { name: 'Sack', grams: 5000 },
        { name: 'Bag', grams: 100 },
      ],
    });
    const foodId = food.id;
    const [sack, bag] = food.servings;

    const entries = [
      await logFood({ foodId, grams: 10_000 }),
      await logFood({ foodId, servingId: sack.id, servingCount: 2 }),
      await logFood({ foodId, servingId: bag.id, servingCount: 100 }),
    ];

    for (const entry of entries) {
      expect(entry).toMatchObject({
        grams: 10_000,
        kcal: 100_000,
        proteinG: 10_000,
        fatG: 10_000,
        carbsG: 10_000,
      });
    }
    expect(await day()).toMatchObject({
      totals: { kcal: 300_000, proteinG: 30_000, fatG: 30_000, carbsG: 30_000 },
      entries,
    });
  });

  // The service writes them whole; this is for whatever else will write them,
  // such as a copy or an import
  describe('an entry in the database', () => {
    const insert = (columns: object) => {
      const row = { userId: user.id, date: DATE, time: '08:30', ...columns };
      const names = Object.keys(row).map((name) => `"${name}"`);
      const places = names.map((_, i) => `$${i + 1}`);
      return app
        .get(DataSource)
        .query(
          `INSERT INTO "log_entry" (${names.join()}) VALUES (${places.join()})`,
          Object.values(row),
        );
    };
    const per100g = {
      kcalPer100g: 400,
      proteinPer100g: 30,
      fatPer100g: 10,
      carbsPer100g: 40,
    };
    const food = {
      kind: 'FOOD',
      name: 'Bar',
      grams: 50,
      ...per100g,
      kcal: 200,
      proteinG: 15,
      fatG: 5,
      carbsG: 20,
    };
    const serving = { servingName: 'Bar', servingGrams: 50, servingCount: 1 };
    const quick = { kind: 'QUICK_ADD', kcal: 200 };

    const wholeRecipe = {
      recipeServings: 3,
      recipeKcal: 600,
      recipeProteinG: 45,
      recipeFatG: 15,
      recipeCarbsG: 60,
    };
    const cooked = { recipeCookedGrams: 300, grams: 100 };
    const recipe = {
      kind: 'RECIPE',
      name: 'Porridge',
      servingCount: 1,
      ...wholeRecipe,
      kcal: 200,
      proteinG: 15,
      fatG: 5,
      carbsG: 20,
    };

    it('can be a food, weighed or by servings, or a quick add', async () => {
      await insert(food);
      await insert({ ...food, ...serving });
      await insert(quick);
      expect((await day()).entries).toHaveLength(3);
    });

    it('can be a recipe by servings, or by weight when it has one', async () => {
      await insert(recipe);
      await insert({ ...recipe, ...cooked });
      await insert({ ...recipe, ...cooked, servingCount: null });
      expect((await day()).entries).toHaveLength(3);
    });

    it.each([
      ['a food without a weight', { ...food, grams: null }],
      ['a food without a name', { ...food, name: null }],
      ['a food without a value per 100 g', { ...food, fatPer100g: null }],
      ['a food without a macro', { ...food, fatG: null }],
      ['a food with part of a serving', { ...food, servingName: 'Bar' }],
      ['a quick add with a weight', { ...quick, grams: 50 }],
      ['a quick add with values per 100 g', { ...quick, ...per100g }],
      ['a quick add with a serving', { ...quick, ...serving }],
      ['a food with values of a recipe', { ...food, ...wholeRecipe }],
      ['a food with a cooked weight', { ...food, recipeCookedGrams: 300 }],
      ['a quick add with values of a recipe', { ...quick, ...wholeRecipe }],
      [
        'a quick add with a cooked weight',
        { ...quick, recipeCookedGrams: 300 },
      ],
      ['a recipe without a name', { ...recipe, name: null }],
      ['a recipe without its servings', { ...recipe, recipeServings: null }],
      [
        'a recipe without a value of the whole',
        { ...recipe, recipeFatG: null },
      ],
      ['a recipe without a macro', { ...recipe, fatG: null }],
      ['a recipe without an amount', { ...recipe, servingCount: null }],
      ['a recipe with a serving of a food', { ...recipe, ...serving }],
      ['a recipe with values per 100 g', { ...recipe, ...per100g }],
      ['a recipe with grams but no cooked weight', { ...recipe, grams: 100 }],
      [
        'a recipe with a cooked weight but no grams',
        { ...recipe, recipeCookedGrams: 300 },
      ],
    ])('cannot be %s', async (_, columns) => {
      await expect(insert(columns)).rejects.toThrow('check constraint');
    });
  });

  it('refuses an id that is not one', async () => {
    await api.patch('/log-entries/lunch', { time: '09:00' }).expect(400);
  });

  it('refuses a day that is not in the calendar', async () => {
    await api.get('/days/2026-02-30').expect(400);
    await api
      .put('/days/2026-02-30/partly-logged', { partlyLogged: true })
      .expect(400);
    await api
      .post('/log-entries/quick-add', {
        date: '2026-02-30',
        time: '08:00',
        kcal: 1,
      })
      .expect(400);
  });

  describe('two users', () => {
    let other: E2eUser;
    let otherApi: Api;
    let theirs: EntryBody;

    beforeEach(async () => {
      other = await registerAndLogin(app);
      otherApi = apiFor(app, other);
      const food = await createFood(otherApi, BAR);
      theirs = await logFood({ foodId: food.id, grams: 28 }, otherApi);
      await otherApi
        .put(`/days/${DATE}/partly-logged`, { partlyLogged: true })
        .expect(200);
    });

    it("do not see each other's days or marks", async () => {
      const mine = await quickAdd({ kcal: 250 });
      expect(await day()).toMatchObject({
        partlyLogged: false,
        totals: { kcal: 250 },
        entries: [mine],
      });
      await api
        .put(`/days/${DATE}/partly-logged`, { partlyLogged: false })
        .expect(200);
      expect(await day(DATE, otherApi)).toMatchObject({
        partlyLogged: true,
        totals: { kcal: 113 },
        entries: [theirs],
      });
    });

    it("get the 404 of a missing entry for each other's", async () => {
      for (const id of [theirs.id, randomUUID()]) {
        for (const res of [
          await api.patch(`/log-entries/${id}`, { time: '09:00' }),
          await api.delete(`/log-entries/${id}`),
        ]) {
          expect(res.status).toBe(404);
          expect(messageOf(res)).toBe('There is no such entry');
        }
      }
      expect((await day(DATE, otherApi)).entries).toEqual([theirs]);
    });

    it("cannot log each other's foods", async () => {
      const res = await api
        .post('/log-entries/food', {
          date: DATE,
          time: '08:30',
          foodId: theirs.foodId,
          grams: 28,
        })
        .expect(404);
      expect(messageOf(res)).toBe('There is no such food');
      expect((await day()).entries).toEqual([]);
    });

    it('lose their log with their account, and only theirs', async () => {
      const food = await createFood(api, OATS);
      await logFood({ foodId: food.id, grams: 50 });
      await api
        .put(`/days/${DATE}/partly-logged`, { partlyLogged: true })
        .expect(200);
      const dataSource = app.get(DataSource);

      await dataSource.query('DELETE FROM "user" WHERE "id" = $1', [user.id]);

      for (const table of ['log_entry', 'log_day']) {
        const rows: { userId: string }[] = await dataSource.query(
          `SELECT "userId" FROM "${table}"`,
        );
        const owners = rows.map((row) => row.userId);
        expect(owners).not.toContain(user.id);
        expect(owners).toContain(other.id);
      }
    });
  });

  it('needs a signed-in user', async () => {
    const server = app.getHttpServer();
    const entry = `/api/log-entries/${randomUUID()}`;
    await request(server).get(`/api/days/${DATE}`).expect(401);
    await request(server).put(`/api/days/${DATE}/partly-logged`).expect(401);
    await request(server).post('/api/log-entries/food').expect(401);
    await request(server).post('/api/log-entries/quick-add').expect(401);
    await request(server).post('/api/log-entries/recipe').expect(401);
    await request(server).patch(entry).expect(401);
    await request(server).delete(entry).expect(401);
  });
});
