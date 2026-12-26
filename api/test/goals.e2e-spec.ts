import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { addDays } from '../src/expenditure/day';
import { Api, apiFor, refused } from './api-call';
import { createE2eApp, E2eUser, registerAndLogin } from './e2e-app';

// A goal starts on the user's today, which the API takes to be within a day of
// UTC's. Goals here start today and tomorrow, so a run over midnight still fits.
const TODAY = new Date().toISOString().slice(0, 10);
const TOMORROW = addDays(TODAY, 1);
const LONG_AGO = addDays(TODAY, -40);

const YESTERDAY = addDays(TODAY, -1);

// The spec's example, 30 years old: 2,759 kcal at 80 kg
const BODY = {
  sex: 'MALE',
  yearOfBirth: Number(TODAY.slice(0, 4)) - 30,
  heightCm: 180,
  activityLevel: 'MODERATELY_ACTIVE',
};
const LOSE = {
  kind: 'LOSE',
  targetWeightKg: 75,
  speedKgPerWeek: 0.5,
  macroStyle: 'HIGH_CARB',
};
const LOSE_SAVED = { ...LOSE, proteinGPerKg: null, fatPercent: null };
// 2,759 - 550 = 2,209; 440 / 9 = 48.9; (2,200 - 640 - 450) / 4 = 277.5
const LOSE_TARGETS = { kcal: 2200, proteinG: 160, fatG: 50, carbsG: 280 };
const MAINTAIN = { kind: 'MAINTAIN', macroStyle: 'HIGH_CARB' };
const MAINTAIN_SAVED = {
  ...MAINTAIN,
  targetWeightKg: null,
  speedKgPerWeek: null,
  proteinGPerKg: null,
  fatPercent: null,
};
// 550 / 9 = 61.1; (2,750 - 640 - 540) / 4 = 392.5
const MAINTAIN_TARGETS = { kcal: 2750, proteinG: 160, fatG: 60, carbsG: 395 };

// Goals and targets through HTTP and the real database. Every test has its own
// users; the figures are made up.
describe('Goals and targets (e2e)', () => {
  let app: INestApplication<App>;
  let user: E2eUser;
  let api: Api;

  const on = async (date: string, as = api) =>
    (await as.get(`/goals/${date}`).expect(200)).body as unknown;
  const save = async (date: string, goal: object, as = api) =>
    (await as.put(`/goals/${date}`, goal).expect(200)).body as unknown;
  const canHaveGoals = async (as: Api, body: object = BODY) => {
    await as.put('/users/me/body-data', body).expect(200);
    await as.put(`/weigh-ins/${TODAY}`, { weightKg: 80 }).expect(200);
  };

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

  it('says what the estimate is missing: body data, then a weigh-in', async () => {
    for (const code of ['BODY_DATA', 'WEIGH_IN']) {
      for (const sent of [
        api.put(`/goals/${TODAY}`, LOSE),
        api.post(`/goals/${TODAY}/preview`, LOSE),
      ]) {
        const res = await sent.expect(400);
        expect(res.body).toMatchObject({ statusCode: 400, code });
      }
      await api.put('/users/me/body-data', BODY).expect(200);
    }
    expect(await on(TODAY)).toEqual({ goal: null, targets: null });
  });

  describe('with an estimate', () => {
    beforeEach(() => canHaveGoals(api));

    it('has neither before one is saved', async () => {
      expect(await on(TODAY)).toEqual({ goal: null, targets: null });
    });

    it('saves a goal with its targets, from its day on', async () => {
      const goal = { startsOn: TODAY, since: TODAY, ...LOSE_SAVED };
      const targets = { startsOn: TODAY, ...LOSE_TARGETS };

      expect(await save(TODAY, LOSE)).toEqual({ goal, targets, warnings: [] });

      expect(await on(TODAY)).toEqual({ goal, targets });
      expect(await on(addDays(TODAY, 30))).toEqual({ goal, targets });
      expect(await on(addDays(TODAY, -1))).toEqual({
        goal: null,
        targets: null,
      });
    });

    it('keeps for a past day the target it had', async () => {
      await save(TODAY, LOSE);
      const before = await on(TODAY);

      await save(TOMORROW, MAINTAIN);

      expect(await on(TODAY)).toEqual(before);
      expect(await on(TOMORROW)).toEqual({
        goal: { startsOn: TOMORROW, since: TOMORROW, ...MAINTAIN_SAVED },
        targets: { startsOn: TOMORROW, ...MAINTAIN_TARGETS },
      });
    });

    it('keeps it for days long past, and between two changes', async () => {
      // A goal can't be saved for a past day, so this one is put there
      await app.get(DataSource).query(
        `INSERT INTO "daily_target"
           ("userId", "startsOn", "kcal", "proteinG", "fatG", "carbsG")
         VALUES ($1, $2, 3000, 150, 70, 440), ($1, $3, 2900, 150, 65, 430)`,
        [user.id, LONG_AGO, addDays(LONG_AGO, 7)],
      );
      await save(TODAY, LOSE);

      const kcalOn = async (date: string) =>
        ((await on(date)) as { targets: { kcal: number } | null }).targets
          ?.kcal;
      expect(await kcalOn(addDays(LONG_AGO, -1))).toBeUndefined();
      expect(await kcalOn(LONG_AGO)).toBe(3000);
      expect(await kcalOn(addDays(LONG_AGO, 6))).toBe(3000);
      expect(await kcalOn(addDays(LONG_AGO, 7))).toBe(2900);
      expect(await kcalOn(addDays(TODAY, -1))).toBe(2900);
      expect(await kcalOn(TODAY)).toBe(2200);
    });

    it("replaces the same day's goal and targets, all of them", async () => {
      await save(TODAY, {
        ...LOSE,
        macroStyle: 'CUSTOM',
        proteinGPerKg: 1.5,
        fatPercent: 30,
      });
      await save(TODAY, MAINTAIN);

      expect(await on(TODAY)).toEqual({
        goal: { startsOn: TODAY, since: TODAY, ...MAINTAIN_SAVED },
        targets: { startsOn: TODAY, ...MAINTAIN_TARGETS },
      });
    });

    it('takes the place of one that would start later', async () => {
      await save(TOMORROW, LOSE);
      await save(TODAY, MAINTAIN);

      expect(await on(TOMORROW)).toEqual(await on(TODAY));
      expect(await on(TODAY)).toMatchObject({ goal: { kind: 'MAINTAIN' } });
    });

    it('leaves one goal and its own targets when several arrive at once', async () => {
      const speeds = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6];
      const answers = await Promise.all(
        speeds.map((speedKgPerWeek) =>
          save(TODAY, { ...LOSE, speedKgPerWeek }),
        ),
      );

      const { goal, targets } = (await on(TODAY)) as Record<string, unknown>;
      expect(answers).toContainEqual({ goal, targets, warnings: [] });
      const rows: unknown[] = await app
        .get(DataSource)
        .query('SELECT 1 FROM "goal" WHERE "userId" = $1', [user.id]);
      expect(rows).toHaveLength(1);
    });

    it('keeps the figures of the custom style, and only of that', async () => {
      const own = { proteinGPerKg: 1.5, fatPercent: 30 };
      expect(
        await save(TODAY, { ...LOSE, macroStyle: 'CUSTOM', ...own }),
      ).toMatchObject({
        goal: { macroStyle: 'CUSTOM', ...own },
        // 660 / 9 = 73.3; (2,200 - 480 - 675) / 4 = 261.25
        targets: { kcal: 2200, proteinG: 120, fatG: 75, carbsG: 260 },
      });

      expect(await save(TODAY, { ...LOSE, ...own })).toMatchObject({
        goal: LOSE_SAVED,
        targets: LOSE_TARGETS,
      });
    });

    it('keeps a target weight but no speed for maintaining', async () => {
      expect(await save(TODAY, { ...LOSE, kind: 'MAINTAIN' })).toMatchObject({
        goal: { ...MAINTAIN_SAVED, targetWeightKg: 75 },
        targets: MAINTAIN_TARGETS,
      });
      expect(
        await refused(
          api.put(`/goals/${TODAY}`, { ...MAINTAIN, targetWeightKg: 5 }),
        ),
      ).toEqual(['A target weight is between 20 and 400 kg']);
    });

    describe('with a goal set long ago', () => {
      // A goal can't be saved for a past day, so this one is put there
      beforeEach(() =>
        app.get(DataSource).query(
          `INSERT INTO "goal" ("userId", "startsOn", "since", "kind",
             "targetWeightKg", "speedKgPerWeek", "macroStyle")
           VALUES ($1, $2, $2, 'LOSE', 75, 0.5, 'HIGH_CARB')`,
          [user.id, LONG_AGO],
        ),
      );

      it('changes it and lets it go on; past days keep its old figures', async () => {
        const edited = { ...LOSE, speedKgPerWeek: 0.25 };
        const answer = await save(TODAY, { ...edited, edited: true });

        expect(answer).toMatchObject({
          goal: { startsOn: TODAY, since: LONG_AGO, speedKgPerWeek: 0.25 },
        });
        expect(await on(YESTERDAY)).toMatchObject({
          goal: { since: LONG_AGO, speedKgPerWeek: 0.5 },
        });
        expect((await api.get('/goals').expect(200)).body).toEqual([
          {
            ...LOSE_SAVED,
            speedKgPerWeek: 0.25,
            since: LONG_AGO,
            endsOn: null,
          },
        ]);
      });

      it('ends it the day before a new one, also one after an edit that day', async () => {
        await save(TODAY, { ...LOSE, speedKgPerWeek: 0.25, edited: true });
        await save(TODAY, MAINTAIN);

        expect((await api.get('/goals').expect(200)).body).toEqual([
          { ...MAINTAIN_SAVED, since: TODAY, endsOn: null },
          { ...LOSE_SAVED, since: LONG_AGO, endsOn: YESTERDAY },
        ]);
      });

      it('takes one of another kind as new, however it is sent', async () => {
        expect(await save(TODAY, { ...MAINTAIN, edited: true })).toMatchObject({
          goal: { since: TODAY },
        });
      });
    });

    it('lists only their own goals, none at first', async () => {
      const other = apiFor(app, await registerAndLogin(app));
      await save(TODAY, LOSE);
      expect((await other.get('/goals').expect(200)).body).toEqual([]);
    });

    it('warns and saves all the same', async () => {
      const fast = { ...LOSE, speedKgPerWeek: 1.2 };
      // 2,759 - 1,320 = 1,439
      const answer = await save(TODAY, fast);

      expect(answer).toMatchObject({
        targets: { kcal: 1450 },
        warnings: [
          {
            line: 'LOSING_FAST',
            message:
              'This means losing more than 1% of your body weight a week',
          },
          { line: 'FAR_BELOW_EXPENDITURE' },
          { line: 'LOW_CALORIES' },
        ],
      });
      expect(await on(TODAY)).toMatchObject({ goal: { speedKgPerWeek: 1.2 } });
    });

    it('draws the low line by sex', async () => {
      const woman = apiFor(app, await registerAndLogin(app));
      // (800 + 1,125 - 150 - 161) x 1.2 = 1,937; - 660 = 1,277
      await canHaveGoals(woman, {
        ...BODY,
        sex: 'FEMALE',
        activityLevel: 'MOSTLY_SITTING',
      });

      expect(
        await save(TODAY, { ...LOSE, speedKgPerWeek: 0.6 }, woman),
      ).toMatchObject({
        targets: { kcal: 1275 },
        warnings: [{ line: 'FAR_BELOW_EXPENDITURE' }],
      });
    });

    it('previews what saving would answer, and saves nothing', async () => {
      const previewed = await api
        .post(`/goals/${TODAY}/preview`, { ...LOSE, speedKgPerWeek: 1.2 })
        .expect(200);

      expect(await on(TODAY)).toEqual({ goal: null, targets: null });
      expect(previewed.body).toEqual(
        await save(TODAY, { ...LOSE, speedKgPerWeek: 1.2 }),
      );
    });

    it('refuses a speed that leaves nothing to eat', async () => {
      const message =
        'This speed leaves no calories to eat; choose a lower one';
      const tooFast = { ...LOSE, speedKgPerWeek: 5 };
      expect(await refused(api.put(`/goals/${TODAY}`, tooFast))).toBe(message);
      expect(await refused(api.post(`/goals/${TODAY}/preview`, tooFast))).toBe(
        message,
      );
      expect(await on(TODAY)).toEqual({ goal: null, targets: null });
    });

    it("starts a goal only on the user's today", async () => {
      for (const date of [LONG_AGO, addDays(TODAY, 3)]) {
        const message = [`A goal starts today, not on ${date}`];
        expect(await refused(api.put(`/goals/${date}`, LOSE))).toEqual(message);
        expect(await refused(api.post(`/goals/${date}/preview`, LOSE))).toEqual(
          message,
        );
      }
    });

    it("uses and changes nothing of another user's", async () => {
      await save(TODAY, LOSE);
      const mine = await on(TODAY);
      const other = apiFor(app, await registerAndLogin(app));
      expect(await on(TODAY, other)).toEqual({ goal: null, targets: null });

      await canHaveGoals(other);
      await save(TODAY, { ...MAINTAIN, userId: user.id }, other);

      expect(await on(TODAY)).toEqual(mine);
    });

    it('loses them with the account', async () => {
      await save(TODAY, LOSE);
      const dataSource = app.get(DataSource);
      await dataSource.query('DELETE FROM "user" WHERE "id" = $1', [user.id]);

      for (const table of ['goal', 'daily_target']) {
        const rows: unknown[] = await dataSource.query(
          `SELECT 1 FROM "${table}" WHERE "userId" = $1`,
          [user.id],
        );
        expect(rows).toEqual([]);
      }
    });
  });

  it('refuses a wrong date and a wrong goal', async () => {
    expect(await refused(api.get('/goals/2026-02-30'))).toEqual([
      'date must be a real date between 1900 and 2199, written as YYYY-MM-DD',
    ]);
    expect(await refused(api.put('/goals/2026-02-30', LOSE))).toEqual([
      'date must be a real date between 1900 and 2199, written as YYYY-MM-DD',
    ]);
    expect(await refused(api.put(`/goals/${TODAY}`, {}))).toEqual([
      'A goal is to gain, lose or maintain weight',
      'Macro style is high carb, high protein, high fat or custom',
    ]);
  });

  it('needs a signed-in user', async () => {
    const server = app.getHttpServer();
    await request(server).get('/api/goals').expect(401);
    await request(server).get(`/api/goals/${TODAY}`).expect(401);
    await request(server).put(`/api/goals/${TODAY}`).send(LOSE).expect(401);
    await request(server)
      .post(`/api/goals/${TODAY}/preview`)
      .send(LOSE)
      .expect(401);
  });
});
