import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { Api, apiFor, refused } from './api-call';
import { createE2eApp, registerAndLogin } from './e2e-app';

const GROUPS = [
  { id: 'body', cards: ['scale-weight', 'expenditure'] },
  { id: 'insights', cards: [] },
  { id: 'nutrition', cards: ['ironMg', 'kcal'] },
  { id: 'habits', cards: ['weigh-ins'] },
];

describe('Dashboard (e2e)', () => {
  let app: INestApplication<App>;
  let api: Api;

  const groups = async (as = api) =>
    ((await as.get('/dashboard').expect(200)).body as { groups: unknown })
      .groups;

  beforeAll(async () => {
    app = await createE2eApp();
  });

  beforeEach(async () => {
    api = apiFor(app, await registerAndLogin(app));
  });

  afterAll(async () => {
    await app.close();
  });

  it('keeps the user’s own order until it is reset', async () => {
    expect(await groups()).toBeNull();

    const saved = await api.put('/dashboard', { groups: GROUPS }).expect(200);
    expect(saved.body).toEqual({ groups: GROUPS });
    expect(await groups()).toEqual(GROUPS);

    const other = apiFor(app, await registerAndLogin(app));
    expect(await groups(other)).toBeNull();

    const next = [...GROUPS].reverse();
    await api.put('/dashboard', { groups: next }).expect(200);
    expect(await groups()).toEqual(next);

    await api.delete('/dashboard').expect(204);
    expect(await groups()).toBeNull();
  });

  it('refuses an unknown card, and changes nothing', async () => {
    await api.put('/dashboard', { groups: GROUPS }).expect(200);
    const wrong = [...GROUPS.slice(1), { id: 'body', cards: ['steps'] }];
    expect(await refused(api.put('/dashboard', { groups: wrong }))).toEqual([
      'A Dashboard has each of its groups once, and no card twice',
    ]);
    expect(await groups()).toEqual(GROUPS);
  });
});
