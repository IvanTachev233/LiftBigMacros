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
  createRecipe,
  DayBody,
  EntryBody,
  FoodBody,
  ID,
  messageOf,
  NOTHING,
  OATS,
  porridgeOf,
  RecipeBody,
  refused,
} from './api-call';
import { createE2eApp, E2eUser, registerAndLogin } from './e2e-app';

const DATE = '2026-03-01';
const WHEN = { date: DATE, time: '08:30' };

const NO_RECIPE = 'There is no such recipe';
const NO_FOOD = 'There is no such food';
const NO_INGREDIENT = 'This recipe has no such ingredient';
const NO_COOKED_WEIGHT =
  'This recipe has no cooked weight, so it can only be logged by servings';
const TOO_MUCH =
  'An entry of a recipe is at most 10000 kcal and 1000 g of each macro';

// Recipes and logging them, through HTTP and the real database
describe('Recipes (e2e)', () => {
  let app: INestApplication<App>;
  let user: E2eUser;
  let api: Api;
  let oats: FoodBody;
  let bar: FoodBody;

  const recipes = async (as = api) =>
    (await as.get('/recipes').expect(200)).body as RecipeBody[];
  const get = async (id: string) =>
    (await api.get(`/recipes/${id}`).expect(200)).body as RecipeBody;
  const replace = async (id: string, recipe: object) =>
    (await api.put(`/recipes/${id}`, recipe).expect(200)).body as RecipeBody;
  const createPorridge = (changes: object = {}) =>
    createRecipe(api, { ...porridgeOf(oats, bar), ...changes });
  // Another recipe to put in its place
  const plainOats = () => ({
    name: 'Plain oats',
    servings: 1,
    cookedGrams: null,
    ingredients: [{ foodId: oats.id, grams: 100 }],
  });
  const postEntry = (body: object, as = api) =>
    as.post('/log-entries/recipe', { ...WHEN, ...body });
  const log = async (recipeId: string, amount: object) =>
    (await postEntry({ recipeId, ...amount }).expect(201)).body as EntryBody;
  const change = async (id: string, changes: object) =>
    (await api.patch(`/log-entries/${id}`, changes).expect(200))
      .body as EntryBody;
  const day = async () =>
    (await api.get(`/days/${DATE}`).expect(200)).body as DayBody;

  beforeAll(async () => {
    app = await createE2eApp();
  });

  beforeEach(async () => {
    user = await registerAndLogin(app);
    api = apiFor(app, user);
    oats = await createFood(api, OATS);
    bar = await createFood(api, BAR);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('a recipe', () => {
    it('adds up its ingredients, per serving and per 100 g cooked', async () => {
      const recipe = await createPorridge();

      expect(recipe).toEqual({
        id: ID,
        name: 'Porridge',
        servings: 3,
        cookedGrams: 350,
        ingredients: [
          {
            id: ID,
            foodId: oats.id,
            name: 'Oats',
            grams: 80,
            kcal: 296,
            proteinG: 10.4,
            fatG: 5.6,
            carbsG: 48,
          },
          {
            id: ID,
            foodId: bar.id,
            name: 'Protein bar',
            grams: 50,
            kcal: 201.8,
            proteinG: 16.6,
            fatG: 5.5,
            carbsG: 20.9,
          },
        ],
        totals: { kcal: 497.8, proteinG: 27, fatG: 11.1, carbsG: 68.9 },
        perServing: { kcal: 165.9, proteinG: 9, fatG: 3.7, carbsG: 23 },
        per100g: { kcal: 142.2, proteinG: 7.7, fatG: 3.2, carbsG: 19.7 },
      });
      expect(await get(recipe.id)).toEqual(recipe);
    });

    it('needs no cooked weight, and can have a food twice', async () => {
      const recipe = await createPorridge({
        cookedGrams: undefined,
        ingredients: [
          { foodId: oats.id, grams: 80 },
          { foodId: oats.id, grams: 20 },
        ],
      });
      expect(recipe).toMatchObject({
        cookedGrams: null,
        per100g: null,
        totals: { kcal: 370, proteinG: 13, fatG: 7, carbsG: 60 },
      });
      expect(recipe.ingredients.map((i) => i.grams)).toEqual([80, 20]);
    });

    it('is listed by name, whatever the case', async () => {
      for (const name of ['soup', 'Stew', 'Apple pie']) {
        await createPorridge({ name });
      }
      const listed = await recipes();
      expect(listed.map((r) => r.name)).toEqual(['Apple pie', 'soup', 'Stew']);
      expect(listed[0]).toEqual(await get(listed[0].id));
    });

    it('is replaced whole', async () => {
      const { id } = await createPorridge();

      const changed = await replace(id, {
        name: 'Plain oats',
        servings: 1.5,
        cookedGrams: null,
        ingredients: [{ foodId: oats.id, grams: 100 }],
      });

      expect(changed).toMatchObject({
        id,
        name: 'Plain oats',
        servings: 1.5,
        cookedGrams: null,
        totals: { kcal: 370 },
        perServing: { kcal: 246.7 },
        per100g: null,
      });
      expect(changed.ingredients).toHaveLength(1);
      expect(await recipes()).toEqual([changed]);
    });

    it('keeps the lines sent by ingredientId, in the order sent', async () => {
      const recipe = await createPorridge();
      const [first, second] = recipe.ingredients;

      const changed = await replace(recipe.id, {
        ...recipe,
        ingredients: [
          { ingredientId: second.id, grams: 28 },
          { foodId: oats.id, grams: 10 },
          { ingredientId: first.id, grams: 80 },
        ],
      });

      expect(
        changed.ingredients.map(({ foodId, grams, kcal }) => [
          foodId,
          grams,
          kcal,
        ]),
      ).toEqual([
        [bar.id, 28, 113],
        [oats.id, 10, 37],
        [oats.id, 80, 296],
      ]);
    });

    it('takes ids in capitals', async () => {
      const recipe = await createPorridge();
      const [line] = recipe.ingredients;
      const changed = await replace(recipe.id.toUpperCase(), {
        ...recipe,
        ingredients: [
          { ingredientId: line.id.toUpperCase(), grams: 80 },
          { foodId: bar.id.toUpperCase(), grams: 50 },
        ],
      });
      expect(changed.totals).toEqual(recipe.totals);
    });

    it('is unchanged by saving what was read', async () => {
      const recipe = await createPorridge();
      const withoutIds = ({ ingredients, ...rest }: RecipeBody) => ({
        ...rest,
        ingredients: ingredients.map((line) => ({ ...line, id: '' })),
      });
      const saved = await replace(recipe.id, recipe);
      expect(withoutIds(saved)).toEqual(withoutIds(recipe));
    });

    it('is deleted', async () => {
      const { id } = await createPorridge();
      await api.delete(`/recipes/${id}`).expect(204);
      expect(await recipes()).toEqual([]);
      expect(await refused(api.get(`/recipes/${id}`), 404)).toBe(NO_RECIPE);
      expect(await refused(api.delete(`/recipes/${id}`), 404)).toBe(NO_RECIPE);
    });

    it('refuses wrong values, saying which, and saves nothing', async () => {
      const body = {
        name: ' ',
        servings: 0,
        ingredients: [{ foodId: oats.id, grams: 0 }],
      };
      expect(await refused(api.post('/recipes', body))).toEqual([
        'name must be 1 to 100 characters long',
        'servings must be between 1 and 100',
        'ingredients.0.grams must be between 0.1 and 10000',
      ]);
      expect(await recipes()).toEqual([]);
    });

    it('refuses an unknown food or ingredient, and stays as it was', async () => {
      const recipe = await createPorridge();
      const other = await createPorridge({ name: 'Other' });
      const put = (line: object) =>
        api.put(`/recipes/${recipe.id}`, {
          ...recipe,
          name: 'Changed',
          ingredients: [{ ...line, grams: 5 }],
        });

      expect(await refused(put({ foodId: randomUUID() }), 404)).toBe(NO_FOOD);
      for (const ingredientId of [randomUUID(), other.ingredients[0].id]) {
        expect(await refused(put({ ingredientId }), 404)).toBe(NO_INGREDIENT);
      }
      expect(await get(recipe.id)).toEqual(recipe);
    });

    it('has no lines to keep when it is new', async () => {
      const { ingredients } = await createPorridge();
      const body = {
        ...porridgeOf(oats, bar),
        ingredients: [{ ingredientId: ingredients[0].id, grams: 5 }],
      };
      expect(await refused(api.post('/recipes', body))).toBe(
        'A new recipe has no ingredients to keep: give each a foodId',
      );
      expect(await recipes()).toHaveLength(1);
    });

    it('refuses an id that is not one', async () => {
      await api.get('/recipes/porridge').expect(400);
    });
  });

  describe('when a food in it changes', () => {
    const ROLLED = {
      name: 'Rolled oats',
      nutrition: { grams: 100, kcal: 380, proteinG: 14, fatG: 6, carbsG: 62 },
    };

    it('has the new values, and past entries the old ones', async () => {
      const { id } = await createPorridge();
      await log(id, { servingCount: 2 });
      const before = await day();

      await api.put(`/foods/${oats.id}`, ROLLED).expect(200);

      const recipe = await get(id);
      expect(recipe).toMatchObject({
        totals: { kcal: 505.8, proteinG: 27.8, fatG: 10.3, carbsG: 70.5 },
      });
      expect(recipe.ingredients.map((i) => i.name)).toEqual([
        'Rolled oats',
        'Protein bar',
      ]);
      expect(await day()).toEqual(before);
      // 505.8 * 2 / 3
      expect(await log(id, { servingCount: 2 })).toMatchObject({ kcal: 337.2 });
    });

    it('stays as it was without the link when the food is deleted', async () => {
      const recipe = await createPorridge();
      const [first, second] = recipe.ingredients;

      await api.delete(`/foods/${oats.id}`).expect(204);

      expect(await get(recipe.id)).toEqual({
        ...recipe,
        ingredients: [{ ...first, foodId: null }, second],
      });
      // Its line can still be kept, with another weight too
      const changed = await replace(recipe.id, {
        ...recipe,
        ingredients: [{ ingredientId: first.id, grams: 100 }],
      });
      expect(changed.ingredients).toEqual([
        {
          id: ID,
          foodId: null,
          name: 'Oats',
          grams: 100,
          kcal: 370,
          proteinG: 13,
          fatG: 7,
          carbsG: 60,
        },
      ]);
    });
  });

  describe('logging a recipe', () => {
    it('by servings is one entry with a copy of the recipe', async () => {
      const recipe = await createPorridge();

      const entry = await log(recipe.id, { servingCount: 2 });

      // 497.8 * 2 / 3 is 331.9; twice the 165.9 of a serving would be 331.8
      expect(entry).toEqual({
        id: ID,
        ...WHEN,
        kind: 'RECIPE',
        name: 'Porridge',
        foodId: null,
        grams: 233.333,
        serving: null,
        recipeId: recipe.id,
        recipe: { servings: 3, cookedGrams: 350, servingCount: 2 },
        kcal: 331.9,
        proteinG: 18,
        fatG: 7.4,
        carbsG: 45.9,
      });
      expect(await day()).toMatchObject({
        entries: [entry],
        totals: { kcal: 331.9, proteinG: 18, fatG: 7.4, carbsG: 45.9 },
      });
    });

    it('by grams takes its share of the cooked weight', async () => {
      const recipe = await createPorridge();

      // 497.8 * 200 / 350 is 284.5; twice the 142.2 of 100 g would be 284.4
      expect(await log(recipe.id, { grams: 200 })).toMatchObject({
        grams: 200,
        recipe: { servings: 3, cookedGrams: 350, servingCount: null },
        kcal: 284.5,
        proteinG: 15.4,
        fatG: 6.3,
        carbsG: 39.4,
      });
    });

    it('whole equals its ingredients logged one by one', async () => {
      const recipe = await createPorridge();
      const whole = await log(recipe.id, { servingCount: 3 });
      const weighed = await log(recipe.id, { grams: 350 });
      for (const { id } of [whole, weighed]) {
        await api.delete(`/log-entries/${id}`).expect(204);
      }

      for (const { foodId, grams } of recipe.ingredients) {
        await api
          .post('/log-entries/food', { ...WHEN, foodId, grams })
          .expect(201);
      }

      const { totals } = await day();
      expect(totals).toEqual(recipe.totals);
      expect(whole).toMatchObject({ ...totals, grams: 350 });
      expect(weighed).toMatchObject(totals);
    });

    it('is refused by grams without a cooked weight', async () => {
      const { id } = await createPorridge({ cookedGrams: null });

      const byGrams = postEntry({ recipeId: id, grams: 200 });
      expect(await refused(byGrams)).toBe(NO_COOKED_WEIGHT);
      expect((await day()).entries).toEqual([]);

      const entry = await log(id, { servingCount: 1.5 });
      expect(entry).toMatchObject({
        grams: null,
        recipe: { servings: 3, cookedGrams: null, servingCount: 1.5 },
        kcal: 248.9,
        fatG: 5.6,
      });
      expect(
        await refused(api.patch(`/log-entries/${entry.id}`, { grams: 200 })),
      ).toBe(NO_COOKED_WEIGHT);
      expect((await day()).entries).toEqual([entry]);
    });

    it('refuses an unknown recipe', async () => {
      const entry = { recipeId: randomUUID(), servingCount: 1 };
      expect(await refused(postEntry(entry), 404)).toBe(NO_RECIPE);
    });
  });

  describe('a past day', () => {
    let recipe: RecipeBody;
    let before: DayBody;

    const edit = () => replace(recipe.id, plainOats());
    const remove = () => api.delete(`/recipes/${recipe.id}`).expect(204);

    beforeEach(async () => {
      recipe = await createPorridge();
      await log(recipe.id, { servingCount: 2 });
      await log(recipe.id, { grams: 200, time: '19:00' });
      before = await day();
    });

    it('does not change when the recipe is edited', async () => {
      await edit();
      expect(await day()).toEqual(before);
      // New entries have the new values
      expect(await log(recipe.id, { servingCount: 1 })).toMatchObject({
        name: 'Plain oats',
        kcal: 370,
      });
    });

    it('keeps everything but the link when the recipe is deleted', async () => {
      await remove();
      expect(await day()).toEqual({
        ...before,
        entries: before.entries.map((entry) => ({ ...entry, recipeId: null })),
      });
    });

    it.each(['edited', 'deleted'])(
      "scales the entry's own copy when the recipe was %s",
      async (what) => {
        await (what === 'edited' ? edit() : remove());
        const [servings, grams] = before.entries;

        // Each to the other way of logging, and to the whole recipe
        expect(await change(servings.id, { grams: 350 })).toMatchObject({
          name: 'Porridge',
          ...recipe.totals,
          grams: 350,
          recipe: { servings: 3, cookedGrams: 350, servingCount: null },
        });
        expect(await change(grams.id, { servingCount: 3 })).toMatchObject({
          name: 'Porridge',
          ...recipe.totals,
          grams: 350,
          recipe: { servings: 3, cookedGrams: 350, servingCount: 3 },
        });
      },
    );

    it('moves an entry to another time, and refuses a quick add', async () => {
      const [entry] = before.entries;
      expect(await change(entry.id, { time: '20:00' })).toEqual({
        ...entry,
        time: '20:00',
      });
      const quickAdd = api.patch(`/log-entries/${entry.id}`, {
        quickAdd: { kcal: 1 },
      });
      expect(await refused(quickAdd)).toBe('This entry is not a quick add');
    });
  });

  describe('the largest', () => {
    const createDense = (values: object = {}) =>
      createFood(api, {
        name: 'Dense',
        nutrition: {
          grams: 100,
          kcal: 1000,
          proteinG: 100,
          fatG: 100,
          carbsG: 100,
          ...values,
        },
      });
    const largestOf = (food: FoodBody) => ({
      name: 'a'.repeat(100),
      servings: 100,
      cookedGrams: 50_000,
      ingredients: Array.from({ length: 100 }, () => ({
        foodId: food.id,
        grams: 10_000,
      })),
    });

    it('recipe is kept, and logged up to the limits of an entry', async () => {
      const recipe = await createRecipe(api, largestOf(await createDense()));
      expect(recipe.totals).toEqual({
        kcal: 10_000_000,
        proteinG: 1_000_000,
        fatG: 1_000_000,
        carbsG: 1_000_000,
      });

      const most = {
        grams: 50,
        kcal: 10_000,
        proteinG: 1000,
        fatG: 1000,
        carbsG: 1000,
      };
      const entry = await log(recipe.id, { servingCount: 0.1 });
      expect(entry).toMatchObject(most);
      expect(await log(recipe.id, { grams: 50 })).toMatchObject(most);

      for (const amount of [{ servingCount: 0.11 }, { grams: 50.1 }]) {
        const entered = postEntry({ recipeId: recipe.id, ...amount });
        expect(await refused(entered)).toBe(TOO_MUCH);
        const changed = api.patch(`/log-entries/${entry.id}`, amount);
        expect(await refused(changed)).toBe(TOO_MUCH);
      }
      expect((await day()).entries).toHaveLength(2);
    });

    // The lightest label can be the furthest over 1,000 kcal and 100 g
    it('recipe of a food at the rounding margin is kept and logged', async () => {
      const atMargin = { kcal: 6, proteinG: 0.6, fatG: 0.6, carbsG: 0.6 };
      const food = await createDense({ grams: 0.1, ...atMargin });
      const recipe = await createRecipe(api, largestOf(food));
      expect(recipe.totals).toEqual({
        kcal: 60_000_000,
        proteinG: 6_000_000,
        fatG: 6_000_000,
        carbsG: 6_000_000,
      });

      expect(await log(recipe.id, { servingCount: 0.01 })).toMatchObject({
        grams: 5,
        kcal: 6000,
        proteinG: 600,
        fatG: 600,
        carbsG: 600,
      });
    });

    it.each(['kcal', 'proteinG', 'fatG', 'carbsG'])(
      'entry has %s at its limit, and not 0.1 more',
      async (field) => {
        const of = (value: number) =>
          createDense({ ...NOTHING, [field]: value });
        const dense = await of(field === 'kcal' ? 1000 : 100);
        const pinch = await of(0.1);
        // 10,000 kcal or 1,000 g
        const ingredients = [{ foodId: dense.id, grams: 1000 }];
        const most = await createPorridge({ ingredients });
        const over = await createPorridge({
          ingredients: [...ingredients, { foodId: pinch.id, grams: 100 }],
        });

        await log(most.id, { servingCount: 3 });
        await log(most.id, { grams: 350 });
        for (const amount of [{ servingCount: 3 }, { grams: 350 }]) {
          const entered = postEntry({ recipeId: over.id, ...amount });
          expect(await refused(entered)).toBe(TOO_MUCH);
        }
      },
    );

    it('entry weighs 10 kg, and not 0.1 g more', async () => {
      const water = await createDense(NOTHING);
      const weighing = (cookedGrams: number) =>
        createRecipe(api, { ...largestOf(water), servings: 1, cookedGrams });
      const message = 'An entry is at most 10000 g';

      const most = await weighing(10_000);
      const entry = await log(most.id, { servingCount: 1 });
      expect(entry).toMatchObject({ grams: 10_000, kcal: 0 });
      const more = api.patch(`/log-entries/${entry.id}`, {
        servingCount: 1.01,
      });
      expect(await refused(more)).toBe(message);

      const over = await weighing(10_000.1);
      const entered = postEntry({ recipeId: over.id, servingCount: 1 });
      expect(await refused(entered)).toBe(message);
    });
  });

  describe('requests at the same time', () => {
    it.each(['replaced', 'deleted'])(
      'log a recipe as it was, as it is or not at all while it is %s',
      async (what) => {
        for (let round = 0; round < 5; round++) {
          const { id } = await createPorridge();
          const [changed, ...logged] = await Promise.all([
            what === 'replaced'
              ? api.put(`/recipes/${id}`, plainOats())
              : api.delete(`/recipes/${id}`),
            ...Array.from({ length: 8 }, () =>
              postEntry({ recipeId: id, servingCount: 1 }),
            ),
          ]);

          expect(changed.status).toBe(what === 'replaced' ? 200 : 204);
          for (const res of logged) {
            expect([201, 404]).toContain(res.status);
            if (res.status === 404) continue;
            const { name, kcal, grams, recipe } = res.body as EntryBody;
            expect([
              ['Porridge', 165.9, 116.667, 3],
              ['Plain oats', 370, null, 1],
            ]).toContainEqual([name, kcal, grams, recipe?.servings]);
          }
        }
      },
    );

    it.each(['replaced', 'deleted'])(
      'save a recipe while its foods are %s',
      async (what) => {
        for (let round = 0; round < 5; round++) {
          const food = await createFood(api, OATS);
          // The food twice, so that its change reaches several lines
          const lines = [
            { foodId: food.id, grams: 100 },
            { foodId: bar.id, grams: 28 },
            { foodId: food.id, grams: 100 },
          ];
          const body = { ...plainOats(), ingredients: lines };
          const saved = [
            await createRecipe(api, body),
            await createRecipe(api, body),
          ];
          const kept = (recipe: RecipeBody) => ({
            ...body,
            ingredients: recipe.ingredients.map(({ id, grams }) => ({
              ingredientId: id,
              grams,
            })),
          });

          const [changed, ...answers] = await Promise.all([
            what === 'replaced'
              ? api.put(`/foods/${food.id}`, { ...BAR, servings: [] })
              : api.delete(`/foods/${food.id}`),
            api.put(`/recipes/${saved[0].id}`, kept(saved[0])),
            api.put(`/recipes/${saved[1].id}`, body),
            api.post('/recipes', body),
            api.post('/recipes', body),
          ]);

          expect(changed.status).toBe(what === 'replaced' ? 200 : 204);
          expect(answers[0].status).toBe(200);
          for (const { status } of answers) {
            expect([200, 201, 404]).toContain(status);
            if (what === 'replaced') expect(status).not.toBe(404);
          }
          // Whoever came first, every recipe ends with what the food became
          const now = what === 'replaced' ? 'Protein bar' : 'Oats';
          const kcal = what === 'replaced' ? 403.6 : 370;
          for (const { id, ingredients } of await recipes()) {
            for (const line of [ingredients[0], ingredients[2]]) {
              expect(line).toMatchObject({
                name: now,
                kcal,
                foodId: what === 'replaced' ? food.id : null,
              });
            }
            await api.delete(`/recipes/${id}`).expect(204);
          }
        }
      },
    );

    it('log a recipe with the old or the new values of its food', async () => {
      for (let round = 0; round < 5; round++) {
        const food = await createFood(api, OATS);
        const line = { foodId: food.id, grams: 100 };
        const { id } = await createRecipe(api, {
          ...plainOats(),
          ingredients: [line, line],
        });
        const [changed, ...logged] = await Promise.all([
          api.put(`/foods/${food.id}`, BAR),
          ...Array.from({ length: 8 }, () =>
            postEntry({ recipeId: id, servingCount: 1 }),
          ),
        ]);
        expect(changed.status).toBe(200);
        for (const res of logged) {
          expect(res.status).toBe(201);
          // Twice 370 or twice 403.6, never one of each
          expect([740, 807.2]).toContain((res.body as EntryBody).kcal);
        }
      }
    });

    it.each(['replaced', 'deleted'])(
      'delete a recipe while its food is %s',
      async (what) => {
        for (let round = 0; round < 5; round++) {
          const food = await createFood(api, OATS);
          const line = { foodId: food.id, grams: 100 };
          const { id } = await createPorridge({ ingredients: [line, line] });
          const answers = await Promise.all([
            api.delete(`/recipes/${id}`),
            what === 'replaced'
              ? api.put(`/foods/${food.id}`, BAR)
              : api.delete(`/foods/${food.id}`),
          ]);
          expect(answers.map((res) => res.status)).toEqual([
            204,
            what === 'replaced' ? 200 : 204,
          ]);
        }
        expect(await recipes()).toEqual([]);
      },
    );

    // Changing a food locks it and then its lines. A request that had locked a
    // line before it waited for the food would be in a deadlock here
    it.each(['replaced', 'deleted'])(
      'wait for a food being changed before their recipe is %s',
      async (what) => {
        const twice = [
          { foodId: oats.id, grams: 80 },
          { foodId: oats.id, grams: 20 },
        ];
        const { id } = await createPorridge({ ingredients: twice });
        const path = `/recipes/${id}`;
        // Without the food, which is then only in the lines it had
        const withBar = {
          ...porridgeOf(oats, bar),
          ingredients: [{ foodId: bar.id, grams: 28 }],
        };

        const res = await answerAfter(
          app,
          `UPDATE "own_food" SET "name" = 'Rolled oats' WHERE "id" = $1`,
          oats.id,
          what === 'replaced' ? api.put(path, withBar) : api.delete(path),
          `UPDATE "recipe_ingredient" SET "name" = 'Rolled oats'
           WHERE "foodId" = $1`,
        );

        expect(res.status).toBe(what === 'replaced' ? 200 : 204);
        expect((await recipes()).map((r) => r.totals.kcal)).toEqual(
          what === 'replaced' ? [113] : [],
        );
      },
    );

    it.each(['kept', 'then deleted'])(
      'keep a line with the values its food was given, the food being %s',
      async (what) => {
        const recipe = await createPorridge();
        const [line] = recipe.ingredients;
        const deletion = 'DELETE FROM "own_food" WHERE "id" = $1';

        const res = await answerAfter(
          app,
          'UPDATE "own_food" SET "kcalPer100g" = 380 WHERE "id" = $1',
          oats.id,
          api.put(`/recipes/${recipe.id}`, {
            ...recipe,
            ingredients: [{ ingredientId: line.id, grams: 100 }],
          }),
          'UPDATE "recipe_ingredient" SET "kcalPer100g" = 380 WHERE "foodId" = $1',
          ...(what === 'kept' ? [] : [deletion]),
        );

        expect(res.status).toBe(200);
        expect((res.body as RecipeBody).ingredients).toMatchObject([
          { foodId: what === 'kept' ? oats.id : null, name: 'Oats', kcal: 380 },
        ]);
      },
    );

    it('replace a recipe one after the other, and delete it', async () => {
      const { id } = await createPorridge();
      const answers = await Promise.all(
        Array.from({ length: 8 }, (_, i) =>
          api.put(
            `/recipes/${id}`,
            i % 2 ? plainOats() : porridgeOf(oats, bar),
          ),
        ),
      );
      expect(answers.map((res) => res.status)).toEqual(Array(8).fill(200));
      const { name, ingredients } = await get(id);
      expect(ingredients).toHaveLength(name === 'Porridge' ? 2 : 1);

      const [deleted, ...others] = await Promise.all([
        api.delete(`/recipes/${id}`),
        api.put(`/recipes/${id}`, plainOats()),
        api.put(`/foods/${oats.id}`, BAR),
        api.delete(`/foods/${bar.id}`),
      ]);
      expect(deleted.status).toBe(204);
      for (const { status } of others) {
        expect([200, 204, 404]).toContain(status);
      }
      expect(await recipes()).toEqual([]);
    });

    // The races the tests above only may hit: the request arrives while the
    // deletion is still open, and the deletion then goes through
    it('answer 404, not 500, for a recipe being deleted', async () => {
      const recipe = await createPorridge();
      const deletion = 'DELETE FROM "recipe" WHERE "id" = $1';
      const entry = { recipeId: recipe.id, servingCount: 1 };
      const res = await answerAfter(app, deletion, recipe.id, postEntry(entry));
      expect(res.status).toBe(404);
      expect(messageOf(res)).toBe(NO_RECIPE);
    });

    it('answer 404, not 500, for a food being deleted', async () => {
      const res = await answerAfter(
        app,
        'DELETE FROM "own_food" WHERE "id" = $1',
        oats.id,
        api.post('/recipes', porridgeOf(oats, bar)),
      );
      expect(res.status).toBe(404);
      expect(messageOf(res)).toBe(NO_FOOD);
      expect(await recipes()).toEqual([]);
    });
  });

  describe('two users', () => {
    let other: E2eUser;
    let otherApi: Api;
    let theirs: RecipeBody;

    beforeEach(async () => {
      other = await registerAndLogin(app);
      otherApi = apiFor(app, other);
      theirs = await createRecipe(
        otherApi,
        porridgeOf(
          await createFood(otherApi, OATS),
          await createFood(otherApi),
        ),
      );
    });

    it("do not see, change or log each other's recipes", async () => {
      const mine = await createPorridge();
      expect(await recipes()).toEqual([mine]);
      const path = `/recipes/${theirs.id}`;
      const entry = { recipeId: theirs.id, servingCount: 1 };
      for (const sent of [
        api.get(path),
        api.put(path, porridgeOf(oats, bar)),
        api.delete(path),
        postEntry(entry),
      ]) {
        expect(await refused(sent, 404)).toBe(NO_RECIPE);
      }
      expect(await recipes(otherApi)).toEqual([theirs]);
      expect((await day()).entries).toEqual([]);
    });

    it("cannot use each other's foods or ingredients", async () => {
      const mine = await createPorridge();
      const [line] = theirs.ingredients;
      const withLine = (source: object) => ({
        ...porridgeOf(oats, bar),
        ingredients: [{ ...source, grams: 10 }],
      });
      const { foodId, id: ingredientId } = line;
      const path = `/recipes/${mine.id}`;

      const created = api.post('/recipes', withLine({ foodId }));
      expect(await refused(created, 404)).toBe(NO_FOOD);
      const withFood = api.put(path, withLine({ foodId }));
      expect(await refused(withFood, 404)).toBe(NO_FOOD);
      const withKept = api.put(path, withLine({ ingredientId }));
      expect(await refused(withKept, 404)).toBe(NO_INGREDIENT);
      expect(await recipes()).toEqual([mine]);
    });

    it('lose their recipes with their account, and only theirs', async () => {
      const { id } = await createPorridge();
      await log(id, { servingCount: 1 });
      const dataSource = app.get(DataSource);

      await dataSource.query('DELETE FROM "user" WHERE "id" = $1', [user.id]);

      const rows: { id: string }[] = await dataSource.query(
        'SELECT "id" FROM "recipe" WHERE "userId" IN ($1, $2)',
        [user.id, other.id],
      );
      expect(rows).toEqual([{ id: theirs.id }]);
    });
  });

  it('needs a signed-in user', async () => {
    const server = app.getHttpServer();
    const path = `/api/recipes/${randomUUID()}`;
    const body = porridgeOf(oats, bar);
    await request(server).get('/api/recipes').expect(401);
    await request(server).get(path).expect(401);
    await request(server).post('/api/recipes').send(body).expect(401);
    await request(server).put(path).send(body).expect(401);
    await request(server).delete(path).expect(401);
  });
});
