import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { FoodsService } from '../src/foods/foods.service';
import { OwnFood } from '../src/foods/own-food.entity';
import { Nutrients1798266794188 } from '../src/migrations/1798266794188-Nutrients';
import { connectE2eDatabase, e2eDataSourceOptions } from './e2e-database';

// The columns it adds
const ADDED = {
  own_food: { nutrientsPer100g: null },
  recipe_ingredient: { nutrientsPer100g: null },
  log_entry: { nutrientsPer100g: null, recipeNutrients: null },
};

// The Nutrients migration on a database that is in use, as on production
describe('The nutrients migration (e2e)', () => {
  const userId = randomUUID();
  const foodId = randomUUID();
  let dataSource: DataSource;

  const rows = async () => {
    const all: [string, object[]][] = [];
    for (const table of Object.keys(ADDED)) {
      const sql = `SELECT * FROM "${table}" ORDER BY "id"`;
      all.push([table, await dataSource.query<object[]>(sql)]);
    }
    return all;
  };

  afterEach(async () => {
    if (dataSource?.isInitialized) await dataSource.destroy();
  });

  it('keeps the foods, recipes and entries there are, without nutrients', async () => {
    const options = e2eDataSourceOptions();
    dataSource = await connectE2eDatabase({ ...options, migrationsRun: false });
    // Their names end in the 13 digits they run by
    const at = (name = '') => Number(name.slice(-13));
    const { name } = new Nutrients1798266794188();
    const earlier = dataSource.migrations
      .filter((migration) => at(migration.name) < at(name))
      .map((migration) => migration.constructor as new () => never);
    expect(earlier.length).toBeGreaterThan(0);
    await dataSource.destroy();

    dataSource = await connectE2eDatabase({ ...options, migrations: earlier });
    await insertRows(dataSource, userId, foodId);
    const before = await rows();
    expect(before.map(([, { length }]) => length)).toEqual([1, 1, 3]);
    await dataSource.destroy();

    // As the API does when it starts
    dataSource = await connectE2eDatabase({ ...options, dropSchema: false });

    expect(await rows()).toEqual(
      before.map(([table, old]) => [
        table,
        old.map((row) => ({ ...row, ...ADDED[table as keyof typeof ADDED] })),
      ]),
    );
    const foods = new FoodsService(
      dataSource.getRepository(OwnFood),
      dataSource,
    );
    expect((await foods.get(userId, foodId)).nutrition).toEqual({
      grams: 100,
      kcal: 370,
      proteinG: 13,
      fatG: 7,
      carbsG: 60,
    });
  });
});

async function insertRows(
  dataSource: DataSource,
  userId: string,
  foodId: string,
): Promise<void> {
  const recipeId = randomUUID();
  const run = (sql: string, values: unknown[]) => dataSource.query(sql, values);
  await run(
    `INSERT INTO "user" ("id", "email", "passwordHash") VALUES ($1, $2, 'x')`,
    [userId, `e2e-${userId}@example.com`],
  );
  await run(
    `INSERT INTO "own_food" ("id", "userId", "name", "enteredGrams",
       "kcalPer100g", "proteinPer100g", "fatPer100g", "carbsPer100g")
     VALUES ($1, $2, 'Oats', 100, 370, 13, 7, 60)`,
    [foodId, userId],
  );
  await run(
    `INSERT INTO "recipe" ("id", "userId", "name", "servings")
     VALUES ($1, $2, 'Porridge', 2)`,
    [recipeId, userId],
  );
  await run(
    `INSERT INTO "recipe_ingredient" ("recipeId", "position", "foodId", "name",
       "grams", "kcalPer100g", "proteinPer100g", "fatPer100g", "carbsPer100g")
     VALUES ($1, 0, $2, 'Oats', 80, 370, 13, 7, 60)`,
    [recipeId, foodId],
  );
  await run(
    `INSERT INTO "log_entry" ("userId", "date", "time", "kind", "name",
       "foodId", "grams", "kcalPer100g", "proteinPer100g", "fatPer100g",
       "carbsPer100g", "kcal", "proteinG", "fatG", "carbsG")
     VALUES ($1, '2026-03-01', '08:00', 'FOOD', 'Oats',
       $2, 50, 370, 13, 7, 60, 185, 6.5, 3.5, 30)`,
    [userId, foodId],
  );
  await run(
    `INSERT INTO "log_entry" ("userId", "date", "time", "kind", "name",
       "recipeId", "servingCount", "recipeServings", "recipeKcal",
       "recipeProteinG", "recipeFatG", "recipeCarbsG",
       "kcal", "proteinG", "fatG", "carbsG")
     VALUES ($1, '2026-03-01', '09:00', 'RECIPE', 'Porridge',
       $2, 1, 2, 296, 10.4, 5.6, 48, 148, 5.2, 2.8, 24)`,
    [userId, recipeId],
  );
  await run(
    `INSERT INTO "log_entry" ("userId", "date", "time", "kind", "kcal")
     VALUES ($1, '2026-03-01', '10:00', 'QUICK_ADD', 250)`,
    [userId],
  );
}
