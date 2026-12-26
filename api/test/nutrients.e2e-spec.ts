import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { NUTRIENT_NAMES } from '../src/foods/nutrients';
import {
  Api,
  apiFor,
  BAR,
  createFood,
  createRecipe,
  DayBody,
  EntryBody,
  FoodBody,
  OATS,
  porridgeOf,
  RecipeBody,
  refused,
} from './api-call';
import { createE2eApp, E2eUser, registerAndLogin } from './e2e-app';

const DATE = '2026-03-01';
const WHEN = { date: DATE, time: '08:30' };

// Made-up foods. Fibre is known for the oats only, and nobody knows the iron
const OATS_NUTRIENTS = { saturatedFatG: 1.2, sugarsG: 0, fibreG: 9.5 };
const BAR_NUTRIENTS = { saturatedFatG: 1.1, sugarsG: 2.35, vitaminDMcg: 0.125 };
const withNutrients = (food: typeof OATS, nutrients: object | null) => ({
  ...food,
  nutrition: { ...food.nutrition, nutrients },
});
const NUTRITIOUS_OATS = withNutrients(OATS, OATS_NUTRIENTS);
const NUTRITIOUS_BAR = withNutrients(BAR, BAR_NUTRIENTS);

// The nutrients of ADR 0008 from a food to what is made from it, through HTTP
// and the real database
describe('Nutrients (e2e)', () => {
  let app: INestApplication<App>;
  let user: E2eUser;
  let api: Api;

  const food = async (id: string) =>
    (await api.get(`/foods/${id}`).expect(200)).body as FoodBody;
  const recipe = async (id: string) =>
    (await api.get(`/recipes/${id}`).expect(200)).body as RecipeBody;
  const replaceFood = (id: string, body: object) =>
    api.put(`/foods/${id}`, body).expect(200);
  const log = async (kind: string, body: object) =>
    (await api.post(`/log-entries/${kind}`, { ...WHEN, ...body }).expect(201))
      .body as EntryBody;
  const change = async (id: string, changes: object) =>
    (await api.patch(`/log-entries/${id}`, changes).expect(200))
      .body as EntryBody;
  const day = async (date = DATE) =>
    (await api.get(`/days/${date}`).expect(200)).body as DayBody;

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

  describe('a food', () => {
    it('has those it was given, as typed and per 100 g', async () => {
      const { id } = await createFood(api, NUTRITIOUS_BAR);

      const { nutrition, per100g, servings } = await food(id);

      // Nothing about the others: left out is unknown, and a 0 is a 0
      expect(nutrition).toEqual(NUTRITIOUS_BAR.nutrition);
      expect(per100g.nutrients).toEqual({
        saturatedFatG: 3.928571,
        sugarsG: 8.392857,
        vitaminDMcg: 0.446429,
      });
      expect(servings[0]).not.toHaveProperty('nutrients');
      const { id: oats } = await createFood(api, NUTRITIOUS_OATS);
      expect((await food(oats)).nutrition.nutrients).toEqual(OATS_NUTRIENTS);
      expect((await food(oats)).nutrition.nutrients?.sugarsG).toBe(0);
    });

    it('can have all 51', async () => {
      const all = Object.fromEntries(
        NUTRIENT_NAMES.map((name, i) => [name, 1 + i / 1000]),
      );
      const { id } = await createFood(api, withNutrients(OATS, all));
      expect((await food(id)).nutrition.nutrients).toEqual(all);
    });

    it.each([[undefined], [null], [{}], [{ saltG: null }]])(
      'saves as before with %j for them',
      async (nutrients) => {
        const body = {
          ...OATS,
          nutrition: { ...OATS.nutrition, nutrients },
        };
        const { id } = await createFood(api, body);

        const saved = await food(id);

        expect(saved.nutrition).toStrictEqual(OATS.nutrition);
        expect(saved.per100g).not.toHaveProperty('nutrients');
        const rows: unknown[] = await app
          .get(DataSource)
          .query('SELECT "nutrientsPer100g" FROM "own_food" WHERE "id" = $1', [
            id,
          ]);
        expect(rows).toEqual([{ nutrientsPer100g: null }]);
      },
    );

    it('has the new ones after a change, and is unchanged by saving what was read', async () => {
      const { id } = await createFood(api, NUTRITIOUS_BAR);
      const read = await food(id);

      await replaceFood(id, read);
      expect((await food(id)).per100g).toEqual(read.per100g);

      await replaceFood(id, withNutrients(BAR, { saltG: 0.5 }));
      expect((await food(id)).nutrition.nutrients).toEqual({ saltG: 0.5 });

      await replaceFood(id, BAR);
      expect((await food(id)).nutrition).not.toHaveProperty('nutrients');
    });

    it('is refused with an unknown name or over a limit, and nothing is saved', async () => {
      const wrong = { sodiumMg: 5, saturatedFatG: 7.501 };
      const body = withNutrients(OATS, wrong);
      const messages = [
        'nutrition.nutrients.sodiumMg is not one of the nutrients a food can have',
        'nutrition.nutrients.saturatedFatG is 7.501 for 7 g of fat; the most is 7.5',
      ];

      expect(await refused(api.post('/foods', body))).toEqual(messages);
      expect((await api.get('/foods').expect(200)).body).toEqual([]);
      const { id } = await createFood(api, NUTRITIOUS_OATS);
      expect(await refused(api.put(`/foods/${id}`, body))).toEqual(messages);
      expect((await food(id)).nutrition.nutrients).toEqual(OATS_NUTRIENTS);
    });
  });

  describe('a logged food', () => {
    it('has them for its amount, and for another one', async () => {
      const { id, servings } = await createFood(api, NUTRITIOUS_BAR);

      const entry = await log('food', {
        foodId: id,
        servingId: servings[0].id,
        servingCount: 2,
      });

      expect(entry.nutrients).toEqual({
        saturatedFatG: 2.2,
        sugarsG: 4.7,
        vitaminDMcg: 0.25,
      });
      expect(entry).not.toHaveProperty('incompleteNutrients');
      expect((await day()).entries).toEqual([entry]);
      expect((await change(entry.id, { grams: 28 })).nutrients).toEqual(
        BAR_NUTRIENTS,
      );
    });

    it.each(['edited', 'deleted'])(
      'keeps them when the food is %s',
      async (what) => {
        const { id } = await createFood(api, NUTRITIOUS_BAR);
        const entry = await log('food', { foodId: id, grams: 56 });
        const none = await createFood(api, OATS);
        await log('food', { foodId: none.id, grams: 100, time: '09:00' });
        const before = await day();

        await replaceFood(none.id, NUTRITIOUS_OATS);
        if (what === 'edited') {
          await replaceFood(id, withNutrients(BAR, { saltG: 1 }));
          expect(await day()).toEqual(before);
        } else {
          await api.delete(`/foods/${id}`).expect(204);
        }

        const [first, second] = (await day()).entries;
        expect(first.nutrients).toEqual(entry.nutrients);
        // Logged before its food had any
        expect(second).not.toHaveProperty('nutrients');
        expect((await change(entry.id, { grams: 28 })).nutrients).toEqual(
          BAR_NUTRIENTS,
        );
      },
    );
  });

  it('a quick add has none, whatever is sent', async () => {
    const entry = await log('quick-add', { kcal: 5, nutrients: { saltG: 1 } });
    expect(entry).not.toHaveProperty('nutrients');
  });

  describe('a recipe', () => {
    let oats: FoodBody;
    let bar: FoodBody;

    beforeEach(async () => {
      oats = await createFood(api, NUTRITIOUS_OATS);
      bar = await createFood(api, NUTRITIOUS_BAR);
    });

    it('adds them up, and says which sums lack an ingredient', async () => {
      const made = await createRecipe(api, porridgeOf(oats, bar));

      // 80 g of the oats and 50 g of the bar
      const totals = {
        saturatedFatG: 2.9243,
        sugarsG: 4.1964,
        fibreG: 7.6,
        vitaminDMcg: 0.2232,
      };
      expect(made.totals.nutrients).toEqual(totals);
      expect(made.incompleteNutrients).toEqual(['fibreG', 'vitaminDMcg']);
      expect(made.perServing.nutrients).toEqual({
        saturatedFatG: 0.9748,
        sugarsG: 1.3988,
        fibreG: 2.5333,
        vitaminDMcg: 0.0744,
      });
      expect(made.per100g?.nutrients).toMatchObject({ fibreG: 2.1714 });
      expect(await recipe(made.id)).toEqual(made);
      expect((await api.get('/recipes').expect(200)).body).toEqual([made]);
    });

    it('says nothing is missing when every ingredient has them', async () => {
      const made = await createRecipe(api, porridgeOf(oats, oats));
      expect(made.totals.nutrients).toEqual({
        saturatedFatG: 1.56,
        sugarsG: 0,
        fibreG: 12.35,
      });
      expect(made).not.toHaveProperty('incompleteNutrients');
    });

    it('is as before when no ingredient has any', async () => {
      const plain = await createFood(api, OATS);
      const made = await createRecipe(api, porridgeOf(plain, plain));
      expect(made.totals).not.toHaveProperty('nutrients');
      expect(made.perServing).not.toHaveProperty('nutrients');
      expect(made.per100g).not.toHaveProperty('nutrients');
      expect(made).not.toHaveProperty('incompleteNutrients');
    });

    it('follows a corrected food, and keeps them when it is deleted', async () => {
      const { id } = await createRecipe(api, porridgeOf(oats, bar));

      await replaceFood(bar.id, withNutrients(BAR, { fibreG: 2.8 }));
      const corrected = await recipe(id);
      expect(corrected.totals.nutrients).toEqual({
        saturatedFatG: 0.96,
        sugarsG: 0,
        fibreG: 12.6,
      });
      expect(corrected.incompleteNutrients).toEqual([
        'saturatedFatG',
        'sugarsG',
      ]);

      await api.delete(`/foods/${bar.id}`).expect(204);
      expect((await recipe(id)).totals).toEqual(corrected.totals);
      // Its line is saved again from its own copy
      const saved = await api
        .put(`/recipes/${id}`, {
          ...corrected,
          ingredients: corrected.ingredients.map(({ id, grams }) => ({
            ingredientId: id,
            grams,
          })),
        })
        .expect(200);
      expect((saved.body as RecipeBody).totals).toEqual(corrected.totals);
    });

    it('is logged with its share of them, which past entries keep', async () => {
      const made = await createRecipe(api, porridgeOf(oats, bar));

      const served = await log('recipe', {
        recipeId: made.id,
        servingCount: 1,
      });
      const weighed = await log('recipe', { recipeId: made.id, grams: 100 });

      expect(served.nutrients).toEqual(made.perServing.nutrients);
      expect(weighed.nutrients).toEqual(made.per100g?.nutrients);
      for (const entry of [served, weighed]) {
        expect(entry.incompleteNutrients).toEqual(['fibreG', 'vitaminDMcg']);
      }

      const before = await day();
      await replaceFood(bar.id, BAR);
      await api.put(`/recipes/${made.id}`, porridgeOf(oats, oats)).expect(200);
      expect(await day()).toEqual(before);
      // Each to the other way of logging, and to the whole recipe
      for (const [entry, all] of [
        [served, { grams: 350 }],
        [weighed, { servingCount: 3 }],
      ] as const) {
        expect(await change(entry.id, all)).toMatchObject({
          nutrients: made.totals.nutrients,
          incompleteNutrients: made.incompleteNutrients,
        });
      }
    });
  });

  it('a copied entry keeps them', async () => {
    const oats = await createFood(api, NUTRITIOUS_OATS);
    const bar = await createFood(api, NUTRITIOUS_BAR);
    const { id } = await createRecipe(api, porridgeOf(oats, bar));
    await log('food', { foodId: bar.id, grams: 28 });
    await log('recipe', { recipeId: id, servingCount: 1 });
    await replaceFood(bar.id, BAR);

    const target = '2026-03-10';
    await api
      .post('/log-copies', { fromDate: DATE, dates: [target] })
      .expect(201);

    const nutrientsOf = async (date: string) =>
      (await day(date)).entries.map((entry) => [
        entry.nutrients,
        entry.incompleteNutrients,
      ]);
    const copied = await nutrientsOf(target);
    expect(copied).toEqual(await nutrientsOf(DATE));
    expect(copied[0]).toEqual([BAR_NUTRIENTS, undefined]);
    expect(copied[1][1]).toEqual(['fibreG', 'vitaminDMcg']);
    const [entry] = (await day(target)).entries;
    expect((await change(entry.id, { grams: 56 })).nutrients).toMatchObject({
      sugarsG: 4.7,
    });
  });

  it.each([
    ['a food', 'recipeNutrients', 'FOOD'],
    ['a recipe', 'nutrientsPer100g', 'RECIPE'],
    ['a quick add', 'nutrientsPer100g', 'QUICK_ADD'],
    ['a quick add', 'recipeNutrients', 'QUICK_ADD'],
  ])(
    'the database refuses an entry of %s with a value in %s',
    async (_, column, kind) => {
      const oats = await createFood(api, OATS);
      const { id } = await createRecipe(api, porridgeOf(oats, oats));
      await log('food', { foodId: oats.id, grams: 1 });
      await log('recipe', { recipeId: id, servingCount: 1 });
      await log('quick-add', { kcal: 1 });
      await expect(
        app.get(DataSource).query(
          `UPDATE "log_entry" SET "${column}" = '{}'
           WHERE "userId" = $1 AND "kind" = $2`,
          [user.id, kind],
        ),
      ).rejects.toThrow('violates check constraint');
    },
  );
});
