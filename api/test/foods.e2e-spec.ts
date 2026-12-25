import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import {
  Api,
  apiFor,
  BAR,
  createFood,
  EntryBody,
  FoodBody,
  ID,
  messageOf,
  OATS,
} from './api-call';
import { createE2eApp, E2eUser, registerAndLogin } from './e2e-app';

// Own foods with their servings, through HTTP and the real database
describe('Own foods (e2e)', () => {
  let app: INestApplication<App>;
  let user: E2eUser;
  let api: Api;

  const foods = async (path = '', as = api) =>
    (await as.get(`/foods${path}`).expect(200)).body as FoodBody[];
  const names = async (path: string) => (await foods(path)).map((f) => f.name);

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

  it('keeps a food typed per 100 g, with its values for each serving', async () => {
    const food = await createFood(api, OATS);

    expect(food).toEqual({
      id: ID,
      name: 'Oats',
      nutrition: OATS.nutrition,
      per100g: { kcal: 370, proteinG: 13, fatG: 7, carbsG: 60 },
      servings: [
        {
          id: ID,
          name: 'Bowl',
          grams: 45.5,
          kcal: 168.4,
          proteinG: 5.9,
          fatG: 3.2,
          carbsG: 27.3,
        },
      ],
    });
    expect((await api.get(`/foods/${food.id}`).expect(200)).body).toEqual(food);
  });

  it('keeps a food typed per serving per 100 g, and reads back the same', async () => {
    const { id } = await createFood(api, BAR);

    const food = (await api.get(`/foods/${id}`).expect(200)).body as FoodBody;

    expect(food.per100g).toEqual({
      kcal: 403.571429,
      proteinG: 33.214286,
      fatG: 11.071429,
      carbsG: 41.785714,
    });
    expect(food.nutrition).toEqual(BAR.nutrition);
    expect(food.servings[0]).toEqual({
      ...BAR.nutrition,
      id: ID,
      name: 'Bar',
    });
    // In the database too, per 100 g
    const rows: unknown[] = await app
      .get(DataSource)
      .query('SELECT "kcalPer100g" FROM "own_food" WHERE "id" = $1', [id]);
    expect(rows).toEqual([{ kcalPer100g: '403.571429' }]);
  });

  it('takes a small serving whose label was rounded up, and logs it', async () => {
    const scoop = { grams: 4.6, kcal: 18, proteinG: 5, fatG: 0, carbsG: 0 };
    const { id } = await createFood(api, {
      name: 'Protein powder',
      nutrition: scoop,
      servings: [{ name: 'Scoop', grams: 4.6 }],
    });

    const food = (await api.get(`/foods/${id}`).expect(200)).body as FoodBody;
    expect(food.nutrition).toEqual(scoop);
    expect(food.servings).toEqual([{ ...scoop, id: ID, name: 'Scoop' }]);

    const entry = {
      date: '2026-03-05',
      time: '08:00',
      foodId: id,
      servingId: food.servings[0].id,
      servingCount: 1,
    };
    const logged = (await api.post('/log-entries/food', entry).expect(201))
      .body as EntryBody;
    expect(logged).toMatchObject(scoop);
  });

  // The margin counts most in the smallest weight: 600 g of a macro and
  // 6,000 kcal per 100 g
  it('has room for the highest values, and for the largest entry of them', async () => {
    const highest = {
      grams: 0.1,
      kcal: 6,
      proteinG: 0.6,
      fatG: 0.6,
      carbsG: 0.6,
    };
    const { id } = await createFood(api, { ...OATS, nutrition: highest });

    const food = (await api.get(`/foods/${id}`).expect(200)).body as FoodBody;
    expect(food.nutrition).toEqual(highest);

    const entry = {
      date: '2026-03-05',
      time: '08:00',
      foodId: id,
      grams: 10_000,
    };
    const logged = (await api.post('/log-entries/food', entry).expect(201))
      .body as EntryBody;
    expect(logged).toMatchObject({
      kcal: 600_000,
      proteinG: 60_000,
      fatG: 60_000,
      carbsG: 60_000,
    });
  });

  it('needs no servings', async () => {
    const food = await createFood(api, { ...OATS, servings: undefined });
    expect(food.servings).toEqual([]);
  });

  it('lists the foods by name, whatever the case', async () => {
    for (const name of ['milk', 'Oats', 'Apple']) {
      await createFood(api, { ...OATS, name });
    }
    expect(await names('')).toEqual(['Apple', 'milk', 'Oats']);
  });

  it('changes the name, the values and the servings', async () => {
    const { id } = await createFood(api, OATS);

    const changed = (await api.put(`/foods/${id}`, BAR).expect(200))
      .body as FoodBody;

    expect(changed.id).toBe(id);
    expect(changed.name).toBe('Protein bar');
    expect(changed.nutrition).toEqual(BAR.nutrition);
    expect(changed.servings.map((s) => s.name)).toEqual(['Bar', 'Box of 6']);
    expect(await foods()).toEqual([changed]);
  });

  it('is unchanged by saving what was read', async () => {
    const food = await createFood(api, BAR);
    const withoutIds = ({ servings, ...rest }: FoodBody) => ({
      ...rest,
      servings: servings.map((serving) => ({ ...serving, id: '' })),
    });

    const saved = (await api.put(`/foods/${food.id}`, food).expect(200))
      .body as FoodBody;

    expect(withoutIds(saved)).toEqual(withoutIds(food));
  });

  it('deletes a food', async () => {
    const oats = await createFood(api, OATS);
    const bar = await createFood(api, BAR);

    await api.delete(`/foods/${oats.id}`).expect(204);

    expect(await foods()).toEqual([bar]);
    await api.get(`/foods/${oats.id}`).expect(404);
    await api.delete(`/foods/${oats.id}`).expect(404);
  });

  it('refuses a food with wrong values, saying which, and saves nothing', async () => {
    const res = await api
      .post('/foods', {
        name: ' ',
        nutrition: { ...BAR.nutrition, kcal: 400 },
        servings: [{ name: 'Bar', grams: 0 }],
      })
      .expect(400);

    expect(messageOf(res)).toEqual([
      'name must be 1 to 100 characters long',
      'nutrition.kcal is 400 for 28 g; the most is 285',
      'servings.0.grams must be between 0.1 and 5000',
    ]);
    expect(await foods()).toEqual([]);
  });

  it.each([[[]], [[{ name: 'Bar', grams: 28 }]], [null]])(
    'refuses %j in place of a serving, for a new food and a change',
    async (serving) => {
      const food = await createFood(api, OATS);
      const body = { ...BAR, servings: [serving] };

      const created = await api.post('/foods', body);
      const replaced = await api.put(`/foods/${food.id}`, body);

      expect([created.status, replaced.status]).toEqual([400, 400]);
      expect(await foods()).toEqual([food]);
    },
  );

  it('refuses an id that is not one', async () => {
    await api.get('/foods/oats').expect(400);
  });

  it('leaves a food as it was when a change is refused', async () => {
    const food = await createFood(api, OATS);
    await api.put(`/foods/${food.id}`, { ...BAR, name: '' }).expect(400);
    expect(await foods()).toEqual([food]);
  });

  describe('recent and frequent foods', () => {
    const log = async (food: FoodBody, date: string) => {
      const entry = { date, time: '08:00', foodId: food.id, grams: 50 };
      const res = await api.post('/log-entries/food', entry).expect(201);
      return (res.body as { id: string }).id;
    };

    it('are empty before anything is logged', async () => {
      await createFood(api, OATS);
      expect(await names('/recent')).toEqual([]);
      expect(await names('/frequent')).toEqual([]);
    });

    it('come by last use and by number of uses, each once', async () => {
      const oats = await createFood(api, OATS);
      const bar = await createFood(api, BAR);
      const milk = await createFood(api, { ...OATS, name: 'Milk' });
      await createFood(api, { ...OATS, name: 'Never eaten' });
      // Logged last is most recent, even when it is for an earlier day
      await log(oats, '2026-03-05');
      await log(oats, '2026-03-06');
      await log(oats, '2026-03-07');
      await log(milk, '2026-03-05');
      await log(bar, '2026-03-05');
      await log(milk, '2026-03-01');

      expect(await names('/recent')).toEqual(['Milk', 'Protein bar', 'Oats']);
      expect(await names('/frequent')).toEqual(['Oats', 'Milk', 'Protein bar']);
      expect((await foods('/recent'))[1]).toEqual(bar);
    });

    it('put the last used first among foods used as often', async () => {
      const oats = await createFood(api, OATS);
      const bar = await createFood(api, BAR);
      await log(bar, '2026-03-05');
      await log(oats, '2026-03-05');
      expect(await names('/frequent')).toEqual(['Oats', 'Protein bar']);
    });

    it('leave out deleted foods and deleted entries', async () => {
      const oats = await createFood(api, OATS);
      const bar = await createFood(api, BAR);
      await log(oats, '2026-03-05');
      const entryId = await log(bar, '2026-03-05');

      await api.delete(`/foods/${oats.id}`).expect(204);
      expect(await names('/recent')).toEqual(['Protein bar']);
      expect(await names('/frequent')).toEqual(['Protein bar']);

      await api.delete(`/log-entries/${entryId}`).expect(204);
      expect(await names('/recent')).toEqual([]);
      expect(await names('/frequent')).toEqual([]);
    });

    it('look at the last 1,000 foods logged', async () => {
      const oats = await createFood(api, OATS);
      const bar = await createFood(api, BAR);
      await log(oats, '2026-03-05');
      await log(bar, '2026-03-05');
      const copyBar = (times: number) =>
        app.get(DataSource).query(
          `INSERT INTO "log_entry"
             ("userId", "date", "time", "kind", "name", "foodId", "grams",
              "kcalPer100g", "proteinPer100g", "fatPer100g", "carbsPer100g",
              "kcal", "proteinG", "fatG", "carbsG")
           SELECT $1, '2026-03-06', '08:00', 'FOOD', 'Protein bar', $2, 100,
             400, 30, 10, 40, 400, 30, 10, 40
           FROM generate_series(1, $3)`,
          [user.id, bar.id, times],
        );

      await copyBar(998);
      expect(await names('/recent')).toEqual(['Protein bar', 'Oats']);
      expect(await names('/frequent')).toEqual(['Protein bar', 'Oats']);

      await copyBar(1);
      expect(await names('/recent')).toEqual(['Protein bar']);
      expect(await names('/frequent')).toEqual(['Protein bar']);
    });

    it('are at most 20', async () => {
      for (let i = 1; i <= 21; i++) {
        const food = await createFood(api, { ...OATS, name: `Food ${i}` });
        await log(food, '2026-03-05');
      }
      const recent = await names('/recent');
      expect(recent).toHaveLength(20);
      expect(recent[0]).toBe('Food 21');
      expect(await names('/frequent')).toHaveLength(20);
    });
  });

  describe("another user's food", () => {
    let theirs: FoodBody;
    let other: E2eUser;
    let otherApi: Api;

    beforeEach(async () => {
      other = await registerAndLogin(app);
      otherApi = apiFor(app, other);
      theirs = await createFood(otherApi, BAR);
      await otherApi
        .post('/log-entries/food', {
          date: '2026-03-01',
          time: '08:00',
          foodId: theirs.id,
          grams: 28,
        })
        .expect(201);
    });

    it('is in none of the lists', async () => {
      const mine = await createFood(api, OATS);
      expect(await foods()).toEqual([mine]);
      expect(await foods('/recent')).toEqual([]);
      expect(await foods('/frequent')).toEqual([]);
    });

    it('answers like one that does not exist, and stays as it is', async () => {
      for (const id of [theirs.id, randomUUID()]) {
        for (const res of [
          await api.get(`/foods/${id}`),
          await api.put(`/foods/${id}`, OATS),
          await api.delete(`/foods/${id}`),
        ]) {
          expect(res.status).toBe(404);
          expect(messageOf(res)).toBe('There is no such food');
        }
      }
      expect(await foods('', otherApi)).toEqual([theirs]);
    });

    it('stays when this account is deleted', async () => {
      await createFood(api, OATS);
      const dataSource = app.get(DataSource);

      await dataSource.query('DELETE FROM "user" WHERE "id" = $1', [user.id]);

      const rows: { userId: string }[] = await dataSource.query(
        'SELECT "userId" FROM "own_food"',
      );
      const owners = rows.map((row) => row.userId);
      expect(owners).not.toContain(user.id);
      expect(owners).toContain(other.id);
    });
  });

  it('needs a signed-in user', async () => {
    const server = app.getHttpServer();
    const id = randomUUID();
    await request(server).get('/api/foods').expect(401);
    await request(server).get('/api/foods/recent').expect(401);
    await request(server).get('/api/foods/frequent').expect(401);
    await request(server).get(`/api/foods/${id}`).expect(401);
    await request(server).post('/api/foods').send(OATS).expect(401);
    await request(server).put(`/api/foods/${id}`).send(OATS).expect(401);
    await request(server).delete(`/api/foods/${id}`).expect(401);
  });
});
