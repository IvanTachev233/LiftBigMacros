import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { NUTRIENT_NAMES } from '../src/foods/nutrients';
import { Api, apiFor, refused } from './api-call';
import { createE2eApp, registerAndLogin } from './e2e-app';

interface TargetBody {
  nutrient: string;
  kind: string;
  amount: number | null;
  default: { kind: string; amount: number | null };
}

describe('Nutrient targets (e2e)', () => {
  let app: INestApplication<App>;
  let api: Api;

  const all = async (as = api) =>
    (await as.get('/nutrient-targets').expect(200)).body as TargetBody[];
  const of = async (name: string, as = api) =>
    (await all(as)).find(({ nutrient }) => nutrient === name);
  const IRON = { kind: 'MIN', amount: 14 };

  beforeAll(async () => {
    app = await createE2eApp();
  });

  beforeEach(async () => {
    api = apiFor(app, await registerAndLogin(app));
  });

  afterAll(async () => {
    await app.close();
  });

  it('are the defaults of every nutrient until one is set', async () => {
    expect((await all()).map(({ nutrient }) => nutrient)).toEqual(
      NUTRIENT_NAMES,
    );
    expect(await of('ironMg')).toEqual({
      nutrient: 'ironMg',
      ...IRON,
      default: IRON,
    });
    const none = { kind: 'NONE', amount: null };
    expect(await of('sugarsG')).toEqual({
      nutrient: 'sugarsG',
      ...none,
      default: none,
    });
  });

  it('are the user’s own once set, no target too', async () => {
    const saved = await api
      .put('/nutrient-targets/ironMg', { kind: 'MAX', amount: 20.125 })
      .expect(200);
    const own = {
      nutrient: 'ironMg',
      kind: 'MAX',
      amount: 20.125,
      default: IRON,
    };
    expect(saved.body).toEqual(own);
    expect(await of('ironMg')).toEqual(own);

    await api
      .put('/nutrient-targets/ironMg', { kind: 'NONE', amount: 3 })
      .expect(200);
    expect(await of('ironMg')).toMatchObject({ kind: 'NONE', amount: null });

    const other = apiFor(app, await registerAndLogin(app));
    expect(await of('ironMg', other)).toMatchObject(IRON);
  });

  it('go back to the default, one or all', async () => {
    for (const name of ['ironMg', 'zincMg', 'sugarsG']) {
      await api
        .put(`/nutrient-targets/${name}`, { kind: 'MIN', amount: 1 })
        .expect(200);
    }
    await api.delete('/nutrient-targets/ironMg').expect(204);
    expect(await of('ironMg')).toMatchObject(IRON);
    expect(await of('zincMg')).toMatchObject({ amount: 1 });

    await api.delete('/nutrient-targets').expect(204);
    expect(await of('zincMg')).toMatchObject({ amount: 10 });
    expect(await of('sugarsG')).toMatchObject({ kind: 'NONE' });
  });

  it('refuse a nutrient there isn’t and an amount past its limit', async () => {
    const target = { kind: 'MIN', amount: 1 };
    expect(await refused(api.put('/nutrient-targets/kcal', target))).toEqual([
      'There is no such nutrient',
    ]);
    expect(
      await refused(
        api.put('/nutrient-targets/ironMg', { ...target, amount: 0 }),
      ),
    ).toEqual(['The amount is above 0 and at most 100,000']);
    expect(await of('ironMg')).toMatchObject(IRON);
  });
});
