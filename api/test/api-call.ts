import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { E2eUser } from './e2e-app';

/** Requests to /api as one signed-in user: `const api = apiFor(app, user)` */
export function apiFor(app: INestApplication<App>, { token }: E2eUser) {
  const send =
    (method: 'get' | 'post' | 'put' | 'patch' | 'delete') =>
    (path: string, body?: object) =>
      request(app.getHttpServer())
        [method](`/api${path}`)
        .set('Authorization', `Bearer ${token}`)
        .send(body);
  return {
    get: send('get'),
    post: send('post'),
    put: send('put'),
    patch: send('patch'),
    delete: send('delete'),
  };
}

export type Api = ReturnType<typeof apiFor>;

export const messageOf = (res: request.Response) =>
  (res.body as { message: string | string[] }).message;

export const refused = async (sent: request.Test, status = 400) =>
  messageOf(await sent.expect(status));

export const ID = expect.any(String) as string;

export interface ValuesBody {
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
}

// Only those with a value; left out when there are none
type WithNutrients = ValuesBody & { nutrients?: Record<string, number> };

export interface FoodBody {
  id: string;
  name: string;
  nutrition: WithNutrients & { grams: number };
  per100g: WithNutrients;
  servings: (ValuesBody & { id: string; name: string; grams: number })[];
}

export interface RecipeBody {
  id: string;
  name: string;
  servings: number;
  cookedGrams: number | null;
  ingredients: (ValuesBody & {
    id: string;
    foodId: string | null;
    name: string;
    grams: number;
  })[];
  totals: WithNutrients;
  perServing: WithNutrients;
  per100g: WithNutrients | null;
  incompleteNutrients?: string[];
}

export interface EntryBody {
  id: string;
  date: string;
  time: string;
  kind: 'FOOD' | 'QUICK_ADD' | 'RECIPE';
  name: string | null;
  foodId: string | null;
  grams: number | null;
  serving: { name: string; grams: number; count: number } | null;
  recipeId: string | null;
  recipe: {
    servings: number;
    cookedGrams: number | null;
    servingCount: number | null;
  } | null;
  kcal: number;
  proteinG: number | null;
  fatG: number | null;
  carbsG: number | null;
  nutrients?: Record<string, number>;
  incompleteNutrients?: string[];
}

export interface DayBody {
  date: string;
  partlyLogged: boolean;
  totals: ValuesBody;
  entries: EntryBody[];
}

export interface CopyBody {
  id: string;
  entries: number;
}

export const NOTHING = { kcal: 0, proteinG: 0, fatG: 0, carbsG: 0 };

// Made-up foods. The bar is typed per serving, with values that have no exact
// figure per 100 g.
export const OATS = {
  name: 'Oats',
  nutrition: { grams: 100, kcal: 370, proteinG: 13, fatG: 7, carbsG: 60 },
  servings: [{ name: 'Bowl', grams: 45.5 }],
};
export const BAR = {
  name: 'Protein bar',
  nutrition: { grams: 28, kcal: 113, proteinG: 9.3, fatG: 3.1, carbsG: 11.7 },
  servings: [
    { name: 'Bar', grams: 28 },
    { name: 'Box of 6', grams: 168 },
  ],
};

export async function createFood(
  api: Api,
  food: object = OATS,
): Promise<FoodBody> {
  return (await api.post('/foods', food).expect(201)).body as FoodBody;
}

/** A made-up recipe of the two foods above; its totals don't divide by 3 */
export const porridgeOf = (
  oats: Pick<FoodBody, 'id'>,
  bar: Pick<FoodBody, 'id'>,
) => ({
  name: 'Porridge',
  servings: 3,
  cookedGrams: 350,
  ingredients: [
    { foodId: oats.id, grams: 80 },
    { foodId: bar.id, grams: 50 },
  ],
});

export async function createRecipe(
  api: Api,
  recipe: object,
): Promise<RecipeBody> {
  return (await api.post('/recipes', recipe).expect(201)).body as RecipeBody;
}

// Until some query on the e2e database waits for another's lock
export async function untilOneWaits(dataSource: DataSource): Promise<void> {
  for (let tries = 0; tries < 200; tries++) {
    const waiting: unknown[] = await dataSource.query(
      `SELECT 1 FROM pg_stat_activity
       WHERE datname = current_database() AND wait_event_type = 'Lock'`,
    );
    if (waiting.length > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('No query waited for a lock');
}

/**
 * The answer to a request that arrives while a change of the row `id` is still
 * open, and has to wait for it; the change then goes through, after the `rest`
 * of it when it has more than one step.
 */
export async function answerAfter(
  app: INestApplication<App>,
  change: string,
  id: string,
  call: request.Test,
  ...rest: string[]
): Promise<request.Response> {
  const dataSource = app.get(DataSource);
  const runner = dataSource.createQueryRunner();
  try {
    await runner.startTransaction();
    await runner.query(change, [id]);
    // A request is sent once something waits for its answer
    const answer = call.then((res) => res);
    await untilOneWaits(dataSource);
    for (const step of rest) await runner.query(step, [id]);
    await runner.commitTransaction();
    return await answer;
  } finally {
    // Still open when something above failed before the commit
    if (runner.isTransactionActive) await runner.rollbackTransaction();
    await runner.release();
  }
}
