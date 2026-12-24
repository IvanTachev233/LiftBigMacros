import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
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

export interface ValuesBody {
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
}

export interface FoodBody {
  id: string;
  name: string;
  nutrition: ValuesBody & { grams: number };
  per100g: ValuesBody;
  servings: (ValuesBody & { id: string; name: string; grams: number })[];
}

export interface EntryBody {
  id: string;
  date: string;
  time: string;
  kind: 'FOOD' | 'QUICK_ADD';
  name: string | null;
  foodId: string | null;
  grams: number | null;
  serving: { name: string; grams: number; count: number } | null;
  kcal: number;
  proteinG: number | null;
  fatG: number | null;
  carbsG: number | null;
}

export interface DayBody {
  date: string;
  partlyLogged: boolean;
  totals: ValuesBody;
  entries: EntryBody[];
}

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
