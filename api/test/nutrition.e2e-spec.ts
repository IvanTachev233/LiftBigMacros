import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import {
  Api,
  apiFor,
  BAR,
  createFood,
  createRecipe,
  OATS,
  porridgeOf,
  refused,
} from './api-call';
import { createE2eApp, E2eUser, registerAndLogin } from './e2e-app';

const MONDAY = '2026-03-02';
const TUESDAY = '2026-03-03';
const WEDNESDAY = '2026-03-04';

// Made up: only the oats have fibre and iron
const IRON_OATS = {
  ...OATS,
  nutrition: { ...OATS.nutrition, nutrients: { fibreG: 9.5, ironMg: 4 } },
};

interface PeriodBody {
  days: number;
  foods: number;
  values: Record<string, { amount: number; known: number; of: number }>;
}

// What was eaten, through HTTP and the real database
describe('Nutrition (e2e)', () => {
  let app: INestApplication<App>;
  let user: E2eUser;
  let api: Api;

  const period = async (from: string, to = from, as = api) =>
    (await as.get(`/nutrition?from=${from}&to=${to}`).expect(200))
      .body as PeriodBody;
  const days = async (path = '', query = `from=${MONDAY}&to=${WEDNESDAY}`) =>
    (await api.get(`/nutrition/days${path}?${query}`).expect(200))
      .body as unknown;
  const logFood = (date: string, foodId: string, grams: number) =>
    api
      .post('/log-entries/food', { date, time: '08:00', foodId, grams })
      .expect(201);
  const quickAdd = (date: string, body: object) =>
    api
      .post('/log-entries/quick-add', { date, time: '12:00', ...body })
      .expect(201);
  const mark = (date: string, partlyLogged = true) =>
    api.put(`/days/${date}/partly-logged`, { partlyLogged }).expect(200);
  const importDay = (date: string, kcal: number, partlyLogged = false) =>
    app.get(DataSource).query(
      `INSERT INTO "imported_day" ("userId", "date", "kcal", "proteinG", "partlyLogged")
         VALUES ($1, $2, $3, 100, $4)`,
      [user.id, date, kcal, partlyLogged],
    );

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

  it('is nothing without food', async () => {
    expect(await period(MONDAY)).toEqual({
      from: MONDAY,
      to: MONDAY,
      days: 0,
      foods: 0,
      values: {},
    });
    expect(await days()).toEqual([]);
    expect(await days('/ironMg')).toEqual([]);
  });

  it('sums a day, a recipe with a gap in it too', async () => {
    const oats = await createFood(api, IRON_OATS);
    const bar = await createFood(api, BAR);
    const porridge = await createRecipe(api, porridgeOf(oats, bar));
    await logFood(MONDAY, oats.id, 50);
    await logFood(MONDAY, bar.id, 28);
    await api
      .post('/log-entries/recipe', {
        date: MONDAY,
        time: '09:00',
        recipeId: porridge.id,
        servingCount: 1.5,
      })
      .expect(201);

    const { days: count, foods, values } = await period(MONDAY);

    expect([count, foods]).toEqual([1, 3]);
    // 2 of the oats alone, and half of the 3.2 in the 80 g of the recipe
    expect(values.ironMg).toEqual({ amount: 3.6, known: 1, of: 3 });
    expect(values.kcal.known).toBe(3);
    expect(values).not.toHaveProperty('zincMg');
  });

  it('is a part of a day marked partly logged, which a longer period leaves out', async () => {
    const oats = await createFood(api, IRON_OATS);
    await logFood(MONDAY, oats.id, 100);
    await logFood(TUESDAY, oats.id, 200);
    await logFood(WEDNESDAY, oats.id, 50);
    await mark(WEDNESDAY);

    expect((await period(WEDNESDAY)).values.ironMg.amount).toBe(2);
    const week = await period(MONDAY, WEDNESDAY);

    expect([week.days, week.foods]).toEqual([2, 2]);
    expect(week.values.ironMg).toEqual({ amount: 6, known: 2, of: 2 });
    expect(week.values.kcal.amount).toBe(555);
  });

  it('counts an imported total for the calories, but not on a day with entries', async () => {
    const oats = await createFood(api, IRON_OATS);
    await logFood(MONDAY, oats.id, 100);
    await importDay(MONDAY, 9000);
    await importDay(TUESDAY, 1630);
    await importDay(WEDNESDAY, 500, true);

    const week = await period(MONDAY, WEDNESDAY);

    expect([week.days, week.foods]).toEqual([2, 1]);
    expect(week.values.kcal.amount).toBe(1000);
    expect(week.values.fatG).toEqual({ amount: 3.5, known: 1, of: 2 });
    // The imported day says nothing about it, so it isn't halved
    expect(week.values.ironMg).toEqual({ amount: 4, known: 1, of: 1 });
  });

  it('answers each day with food or a mark, in date order', async () => {
    const oats = await createFood(api, IRON_OATS);
    await quickAdd(WEDNESDAY, { kcal: 300 });
    await logFood(MONDAY, oats.id, 100);
    await mark(TUESDAY);
    await mark(MONDAY);
    await mark(MONDAY, false);

    expect(await days()).toEqual([
      {
        date: MONDAY,
        partlyLogged: false,
        kcal: 370,
        proteinG: 13,
        fatG: 7,
        carbsG: 60,
      },
      {
        date: TUESDAY,
        partlyLogged: true,
        kcal: 0,
        proteinG: null,
        fatG: null,
        carbsG: null,
      },
      {
        date: WEDNESDAY,
        partlyLogged: false,
        kcal: 300,
        proteinG: null,
        fatG: null,
        carbsG: null,
      },
    ]);
    expect(await days('/ironMg')).toEqual([
      { date: MONDAY, partlyLogged: false, amount: 4, known: 1, of: 1 },
      { date: WEDNESDAY, partlyLogged: false, amount: 0, known: 0, of: 1 },
    ]);
    // Everything, without bounds
    expect(await days('/kcal', '')).toHaveLength(2);
  });

  it('is each user’s own', async () => {
    const oats = await createFood(api, IRON_OATS);
    await logFood(MONDAY, oats.id, 100);
    const other = apiFor(app, await registerAndLogin(app));
    expect((await period(MONDAY, MONDAY, other)).foods).toBe(0);
  });

  it('refuses a value there isn’t, and a period without both ends', async () => {
    expect(await refused(api.get('/nutrition/days/sodiumMg'))).toEqual([
      'There is no such value',
    ]);
    await refused(api.get('/nutrition'));
    await refused(api.get(`/nutrition?from=${MONDAY}`));
    await refused(api.get(`/nutrition?from=${MONDAY}&to=2026-02-30`));
  });
});
