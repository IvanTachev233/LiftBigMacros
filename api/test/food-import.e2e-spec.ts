import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import {
  withParts,
  withRows,
} from '../src/history-import/testing/crafted-workbook';
import {
  buildCustomFoods,
  buildExport,
} from '../src/history-import/testing/export-fixture';
import {
  answerAfter,
  Api,
  apiFor,
  BAR,
  createFood,
  FoodBody,
  ID,
  messageOf,
} from './api-call';
import { createE2eApp, E2eUser, registerAndLogin } from './e2e-app';

interface ImportBody {
  added: string[];
  weightFromIngredients: string[];
  alreadyThere: string[];
  leftOut: { name: string; reason: string }[];
}

// Made-up foods in the layout of the export
const STEW = {
  'Food Name': 'lentil stew',
  'Serving Size': 'portion',
  'Serving Qty': 1,
  'Serving Weight (g)': 412.35,
  'Calories (kcal)': 480,
  'Fat (g)': 11,
  'Carbs (g)': 62,
  'Protein (g)': 27,
};
const BREAD = {
  'Food Name': 'Corn bread',
  'Serving Size': 'slice',
  'Serving Qty': 1,
  'Serving Weight (g)': 60,
  'Calories (kcal)': 150,
  'Fat (g)': 2,
  'Carbs (g)': 28,
  'Protein (g)': 5,
};
const NAME_ONLY = { 'Food Name': 'Oat milk' };
const TOO_RICH = { ...BREAD, 'Food Name': 'Fudge', 'Calories (kcal)': 700 };

const NO_VALUES = 'The export lacks its calories, macros or serving';

// Own foods from the current app's export, through HTTP and the real database
describe('Import of own foods (e2e)', () => {
  let app: INestApplication<App>;
  let user: E2eUser;
  let api: Api;

  const send = (file: Buffer, { token } = user) =>
    request(app.getHttpServer())
      .post('/api/imports/foods')
      .set('Authorization', `Bearer ${token}`)
      .attach('file', file, 'export.xlsx');
  const importFoods = async (...rows: Parameters<typeof buildCustomFoods>[0]) =>
    (await send(buildCustomFoods(rows)).expect(201)).body as ImportBody;
  const foods = async (as = api) =>
    (await as.get('/foods').expect(200)).body as FoodBody[];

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

  it('adds every food with values, with its serving, and names the rest', async () => {
    expect(await importFoods(STEW, NAME_ONLY, TOO_RICH, BREAD)).toEqual({
      added: ['Lentil stew', 'Corn bread'],
      weightFromIngredients: [],
      alreadyThere: [],
      leftOut: [
        { name: 'Oat milk', reason: NO_VALUES },
        {
          name: 'Fudge',
          reason: 'The number of calories is 700 for 60 g; the most is 605',
        },
      ],
    });

    const slice = { grams: 60, kcal: 150, proteinG: 5, fatG: 2, carbsG: 28 };
    const portion = {
      grams: 412.4,
      kcal: 480,
      proteinG: 27,
      fatG: 11,
      carbsG: 62,
    };
    expect(await foods()).toMatchObject([
      {
        name: 'Corn bread',
        nutrition: slice,
        servings: [{ ...slice, id: ID, name: 'slice' }],
      },
      {
        name: 'Lentil stew',
        nutrition: portion,
        servings: [{ ...portion, id: ID, name: 'portion' }],
      },
    ]);
  });

  it('adds a recipe that was never weighed by the weight of its ingredients', async () => {
    // 3 servings: the export writes 100 g / 3 in place of a weight
    const curry = {
      ...STEW,
      'Food Name': 'Bean curry',
      'Serving Weight (g)': 33.33,
    };
    const soup = { ...curry, 'Food Name': 'Soup' };
    const recipe = {
      'Recipe Name': 'Bean curry',
      'Serving Qty': 3,
      Ingredients: 'Beans | 1 tin | 240 g\nRice | 210 g | 210 g\nStock | 1 ml',
    };
    const recipes = [
      recipe,
      { ...recipe, 'Recipe Name': 'Soup', Ingredients: 'Stock | 500 ml' },
    ];

    const res = await send(buildCustomFoods([BREAD, curry, soup], { recipes }));

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      added: ['Corn bread', 'Bean curry'],
      weightFromIngredients: ['Bean curry'],
      alreadyThere: [],
      leftOut: [{ name: 'Soup', reason: 'The export has no weight for it' }],
    });
    const [added] = await foods();
    const portion = {
      grams: 150,
      kcal: 480,
      proteinG: 27,
      fatG: 11,
      carbsG: 62,
    };
    expect(added.nutrition).toEqual(portion);
    expect(added.servings).toEqual([{ ...portion, id: ID, name: 'portion' }]);
  });

  it('adds the nutrients per 100 g, salt from sodium, and none it does not know', async () => {
    const cells = {
      'Fiber (g)': 3,
      'Sugars Added (g)': 0,
      'Sodium (mg)': 240,
      'Vitamin D (mcg)': 1.5,
      'Iron (mg)': null,
    };
    // Never weighed: 2 servings of 300 g of ingredients
    const curry = { ...STEW, ...cells, 'Food Name': 'Curry' };
    const recipes = [
      {
        'Recipe Name': 'Curry',
        'Serving Qty': 2,
        Ingredients: 'Beans | 1 tin | 300 g',
      },
    ];

    await send(
      buildCustomFoods([{ ...BREAD, ...cells }, curry, STEW], { recipes }),
    ).expect(201);

    const [bread, added, stew] = await foods();
    expect(bread.nutrition).toMatchObject({
      grams: 60,
      nutrients: { fibreG: 3, addedSugarsG: 0, saltG: 0.6, vitaminDMcg: 1.5 },
    });
    expect(bread.per100g.nutrients).toEqual({
      fibreG: 5,
      addedSugarsG: 0,
      saltG: 1,
      vitaminDMcg: 2.5,
    });
    expect(added.nutrition.grams).toBe(150);
    expect(added.per100g.nutrients).toEqual({
      fibreG: 2,
      addedSugarsG: 0,
      saltG: 0.4,
      vitaminDMcg: 1,
    });
    expect(stew.per100g).not.toHaveProperty('nutrients');
  });

  it('adds foods from a file without columns for nutrients', async () => {
    const columns = Object.keys(BREAD);

    await send(buildCustomFoods([BREAD], { columns })).expect(201);

    const [bread] = await foods();
    expect(bread.name).toBe('Corn bread');
    expect(bread.per100g).not.toHaveProperty('nutrients');
  });

  it('adds nothing the second time', async () => {
    await importFoods(STEW, BREAD);
    const before = await foods();

    expect(await importFoods(STEW, BREAD)).toEqual({
      added: [],
      weightFromIngredients: [],
      alreadyThere: ['Lentil stew', 'Corn bread'],
      leftOut: [],
    });
    expect(await foods()).toEqual(before);
  });

  it('leaves an imported food as it was changed since, also when renamed', async () => {
    await importFoods(STEW, BREAD);
    const [bread, stew] = await foods();
    const renamed = await api.put(`/foods/${bread.id}`, BAR).expect(200);
    const corrected = await api
      .put(`/foods/${stew.id}`, {
        ...stew,
        nutrition: { ...stew.nutrition, kcal: 500 },
      })
      .expect(200);

    // The export has other values by now
    const { added, alreadyThere } = await importFoods(
      { ...STEW, 'Calories (kcal)': 490 },
      BREAD,
    );

    expect(added).toEqual([]);
    expect(alreadyThere).toEqual(['Lentil stew', 'Corn bread']);
    expect(await foods()).toEqual([corrected.body, renamed.body]);
  });

  it('counts a food typed with the same name as already there', async () => {
    const typed = await createFood(api, { ...BAR, name: 'CORN bread' });

    expect(await importFoods(BREAD)).toEqual({
      added: [],
      weightFromIngredients: [],
      alreadyThere: ['Corn bread'],
      leftOut: [],
    });
    expect(await foods()).toEqual([typed]);
  });

  it('adds a food again that was deleted', async () => {
    await importFoods(BREAD);
    const [{ id }] = await foods();
    await api.delete(`/foods/${id}`).expect(204);

    expect((await importFoods(BREAD)).added).toEqual(['Corn bread']);
    expect(await foods()).toHaveLength(1);
  });

  it("does not look at another user's foods", async () => {
    await importFoods(BREAD);
    const other = await registerAndLogin(app);

    const res = await send(buildCustomFoods([BREAD]), other).expect(201);

    expect((res.body as ImportBody).added).toEqual(['Corn bread']);
    expect(await foods(apiFor(app, other))).toHaveLength(1);
    expect(await foods()).toHaveLength(1);
  });

  it('adds each food once when two imports arrive together', async () => {
    const file = buildCustomFoods([STEW, BREAD]);

    const answers = await Promise.all([1, 2, 3].map(() => send(file)));

    expect(answers.map(({ status }) => status)).toEqual([201, 201, 201]);
    const added = answers.flatMap(({ body }) => (body as ImportBody).added);
    expect(added.sort()).toEqual(['Corn bread', 'Lentil stew']);
    expect(await foods()).toHaveLength(2);
  });

  it('waits for an import that is not finished, and sees what it added', async () => {
    const res = await answerAfter(
      app,
      'SELECT 1 FROM "user" WHERE "id" = $1 FOR NO KEY UPDATE',
      user.id,
      send(buildCustomFoods([BREAD])),
      `INSERT INTO "own_food"
         ("userId", "name", "exportName", "enteredGrams", "kcalPer100g",
          "proteinPer100g", "fatPer100g", "carbsPer100g")
       VALUES ($1, 'Corn bread', 'Corn bread', 60, 250, 8, 3, 47)`,
    );

    expect(res.status).toBe(201);
    expect((res.body as ImportBody).alreadyThere).toEqual(['Corn bread']);
    expect(await foods()).toHaveLength(1);
  });

  it('cannot hold one food of the export twice, even without the lock', async () => {
    await importFoods(BREAD);

    await expect(
      app.get(DataSource).query(
        `INSERT INTO "own_food"
             ("userId", "name", "exportName", "enteredGrams", "kcalPer100g",
              "proteinPer100g", "fatPer100g", "carbsPer100g")
           VALUES ($1, 'Bread', 'Corn bread', 60, 250, 8, 3, 47)`,
        [user.id],
      ),
    ).rejects.toMatchObject({ driverError: { code: '23505' } });
  });

  it('adds nothing when one food fails to save', async () => {
    const dataSource = app.get(DataSource);
    await dataSource.query(
      `ALTER TABLE "own_food" ADD CONSTRAINT "no_bread"
       CHECK ("name" <> 'Corn bread') NOT VALID`,
    );
    try {
      await send(buildCustomFoods([STEW, BREAD])).expect(500);
    } finally {
      await dataSource.query(
        'ALTER TABLE "own_food" DROP CONSTRAINT "no_bread"',
      );
    }
    expect(await foods()).toEqual([]);
  });

  describe('a file it cannot use', () => {
    it('is refused with what is wrong with it', async () => {
      const notAWorkbook = await send(Buffer.from('not a workbook'));
      const otherExport = await send(buildExport({ rows: [] }));

      expect([notAWorkbook.status, otherExport.status]).toEqual([400, 400]);
      expect(messageOf(notAWorkbook)).toBe(
        'The file is not a readable .xlsx workbook.',
      );
      expect(messageOf(otherExport)).toBe(
        'The file has no "Custom Foods" sheet. Sheets found: "Quick Export", "Food Log".',
      );
    });

    it('has its cells repeated to the user and not in a log', async () => {
      const written = [process.stdout, process.stderr].map((stream) =>
        jest.spyOn(stream, 'write').mockReturnValue(true),
      );
      const res = await send(
        buildCustomFoods([BREAD, { ...STEW, 'Fat (g)': 'secret cell' }]),
      );
      const logged = written.flatMap((write) => write.mock.calls).join();
      written.forEach((write) => write.mockRestore());

      expect(res.status).toBe(400);
      expect(messageOf(res)).toBe(
        'Sheet "Custom Foods", row 3, column "Fat (g)": expected a number, found "secret cell".',
      );
      expect(logged).not.toContain('secret cell');
      expect(await foods()).toEqual([]);
    });

    it('is refused over 10 MB', async () => {
      const most = 10 * 1024 * 1024;

      const atLimit = await send(Buffer.alloc(most));
      const over = await send(Buffer.alloc(most + 1));

      // Of the right size, though not a workbook
      expect(atLimit.status).toBe(400);
      expect(over.status).toBe(413);
      expect(messageOf(over)).toBe('File too large');
    });

    it('is refused when it is made to use up the memory, and the API goes on', async () => {
      const file = buildCustomFoods([BREAD]);
      const unpacksToTooMuch = withParts(file, {
        'xl/theme/theme1.xml': new Uint8Array(30 * 1024 * 1024),
      });
      const farOff = withRows(file, 2, '<row r="3000000"/>');

      const [health, ...answers] = await Promise.all([
        api.get('/health'),
        send(unpacksToTooMuch),
        send(farOff),
      ]);

      expect(health.status).toBe(200);
      expect(answers.map(({ status }) => status)).toEqual([400, 400]);
      expect(answers.map(messageOf)).toEqual([
        'The file is too big once unpacked: the most is 10 MB.',
        'A sheet in the file is too big: the most is 100,000 rows and 1,000,000 cells, with the empty ones between them.',
      ]);
      expect(await foods()).toEqual([]);
      expect((await importFoods(BREAD)).added).toEqual(['Corn bread']);
    });

    it('is refused when there is none, or in another field', async () => {
      const none = await api.post('/imports/foods', {});
      const otherField = await request(app.getHttpServer())
        .post('/api/imports/foods')
        .set('Authorization', `Bearer ${user.token}`)
        .attach('export', buildCustomFoods([BREAD]), 'export.xlsx');

      expect([none.status, otherField.status]).toEqual([400, 400]);
      expect(messageOf(none)).toBe('File is required');
      expect(await foods()).toEqual([]);
    });
  });

  it('needs a signed-in user', async () => {
    await request(app.getHttpServer()).post('/api/imports/foods').expect(401);
  });
});
