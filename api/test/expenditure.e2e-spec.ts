import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { addDays } from '../src/expenditure/day';
import {
  EXPENDITURE_ALGORITHM_VERSION,
  estimateExpenditure,
} from '../src/expenditure/expenditure-filter';
import { Api, apiFor, refused } from './api-call';
import { createE2eApp, registerAndLogin } from './e2e-app';

interface ExpenditureBody {
  algorithmVersion: string;
  missing: 'BODY_DATA' | 'WEIGH_IN' | null;
  days: {
    date: string;
    estimateKcal: number;
    lowKcal: number;
    highKcal: number;
    state: 'ON_PAUSE' | 'UPDATING' | 'CONFIDENT';
    trendWeightKg: number | null;
    energyBalanceKcal: number | null;
  }[];
}

// The spec's example, 30 in 2026: 2,759 kcal at 80 kg
const BODY = {
  sex: 'MALE',
  yearOfBirth: 1996,
  heightCm: 180,
  activityLevel: 'MODERATELY_ACTIVE',
};
const FIRST = '2026-03-01';
const day = (number: number) => addDays(FIRST, number - 1);

// Expenditure through HTTP and the real database. Every test has its own
// users; weights and food are made up.
describe('Expenditure (e2e)', () => {
  let app: INestApplication<App>;
  let api: Api;

  const expenditure = async (query = '', as = api) =>
    (await as.get(`/expenditure${query}`).expect(200)).body as ExpenditureBody;
  const weigh = (date: string, weightKg: number, as = api) =>
    as.put(`/weigh-ins/${date}`, { weightKg }).expect(200);
  const eat = (date: string, kcal: number, as = api) =>
    as
      .post('/log-entries/quick-add', { date, time: '12:00', kcal })
      .expect(201);
  // Falling 0.1 kg a day on two entries that add up to 2,000 kcal
  const logDays = async (count: number, as = api) => {
    for (let number = 1; number <= count; number++) {
      await weigh(day(number), Math.round((80 - number / 10) * 10) / 10, as);
      await eat(day(number), 1200.5, as);
      await eat(day(number), 799.5, as);
    }
  };

  beforeAll(async () => {
    app = await createE2eApp();
  });

  beforeEach(async () => {
    api = apiFor(app, await registerAndLogin(app));
  });

  afterAll(async () => {
    await app.close();
  });

  it('says what is missing: body data first, then a weigh-in', async () => {
    const nothing = {
      algorithmVersion: EXPENDITURE_ALGORITHM_VERSION,
      days: [],
    };
    await weigh(FIRST, 80);
    expect(await expenditure()).toEqual({ ...nothing, missing: 'BODY_DATA' });

    await api.put('/users/me/body-data', BODY).expect(200);
    await api.delete(`/weigh-ins/${FIRST}`).expect(204);
    await eat(FIRST, 2000);
    expect(await expenditure()).toEqual({ ...nothing, missing: 'WEIGH_IN' });
  });

  describe('with body data', () => {
    beforeEach(async () => {
      await api.put('/users/me/body-data', BODY).expect(200);
    });

    it("gives the formula's figure, on pause, with one weigh-in", async () => {
      await weigh(FIRST, 80);

      const body = await expenditure(`?to=${FIRST}`);

      expect(body).toMatchObject({
        algorithmVersion: EXPENDITURE_ALGORITHM_VERSION,
        missing: null,
        days: [
          {
            date: FIRST,
            estimateKcal: 2759,
            state: 'ON_PAUSE',
            trendWeightKg: 80,
            energyBalanceKcal: null,
          },
        ],
      });
    });

    it("gives the engine's figures for the days asked for", async () => {
      await logDays(12);
      const engine = estimateExpenditure(
        Array.from({ length: 12 }, (_, i) => ({
          date: day(i + 1),
          scaleWeightKg: Math.round((80 - (i + 1) / 10) * 10) / 10,
          intakeKcal: 2000,
        })),
        // (799 + 1,125 - 150 + 5) x 1.55
        { startKcal: 2757 },
      );

      const { days } = await expenditure(`?from=${day(9)}&to=${day(12)}`);

      expect(days.map(({ date }) => date)).toEqual([9, 10, 11, 12].map(day));
      expect(
        days.map(({ estimateKcal, lowKcal, highKcal }) => ({
          estimateKcal,
          lowKcal,
          highKcal,
          holding: false,
        })),
      ).toEqual(engine.slice(8));
      expect(days.at(-1)).toMatchObject({
        state: 'UPDATING',
        energyBalanceKcal: 2000 - engine[11].estimateKcal,
      });
    });

    it('leaves out a partly logged day, until the mark is taken off', async () => {
      await logDays(10);
      const query = `?to=${day(10)}`;
      const before = await expenditure(query);

      const mark = (partlyLogged: boolean) =>
        api.put(`/days/${day(8)}/partly-logged`, { partlyLogged }).expect(200);
      await eat(day(8), 5000);
      await mark(true);
      const marked = await expenditure(query);
      // As the other days average 2,000, the marked one would raise it
      expect(
        marked.days[9].energyBalanceKcal! + marked.days[9].estimateKcal,
      ).toBeCloseTo(2000, 6);

      await mark(false);
      const counted = await expenditure(query);
      expect(
        counted.days[9].energyBalanceKcal! + counted.days[9].estimateKcal,
      ).toBeCloseTo(2000 + 5000 / 7, 6);
      expect(counted).not.toEqual(before);
    });

    it('takes a day that adds up to 0 kcal for one without food', async () => {
      await logDays(6);
      await weigh(day(8), 79);
      const query = `?to=${day(8)}`;
      const before = await expenditure(query);

      await eat(day(7), 0);

      expect(await expenditure(query)).toEqual(before);
    });

    it("doesn't count what is logged today or later", async () => {
      await logDays(9);
      await weigh(day(10), 79);
      const query = `?to=${day(10)}`;
      const before = await expenditure(query);

      await eat(day(10), 4000);
      await eat(day(11), 4000);

      expect(await expenditure(query)).toEqual(before);
    });

    it('goes on pause when food is missing on 4 of the last 7 days', async () => {
      await logDays(8);
      const stateOn = async (date: string) =>
        (await expenditure(`?to=${date}`)).days.at(-1)?.state;
      await weigh(day(12), 78.8);

      expect(await stateOn(day(8))).toBe('UPDATING');
      expect(await stateOn(day(11))).toBe('UPDATING');
      expect(await stateOn(day(13))).toBe('ON_PAUSE');
    });

    it('follows a new weigh-in at once', async () => {
      await logDays(10);
      const query = `?to=${day(10)}`;
      const before = (await expenditure(query)).days[9];

      await weigh(day(10), 78);

      const after = (await expenditure(query)).days[9];
      // Lighter than expected on the same food: more was spent
      expect(after.estimateKcal).toBeGreaterThan(before.estimateKcal);
      expect(after.trendWeightKg).toBeLessThan(before.trendWeightKg!);
    });

    it("uses nothing of another user's", async () => {
      await logDays(6);
      const before = await expenditure();

      const other = apiFor(app, await registerAndLogin(app));
      await weigh(day(1), 120, other);
      await eat(day(2), 6000, other);
      await other
        .put(`/days/${day(3)}/partly-logged`, { partlyLogged: true })
        .expect(200);

      expect(await expenditure()).toEqual(before);
      expect(await expenditure('', other)).toMatchObject({
        missing: 'BODY_DATA',
        days: [],
      });
    });
  });

  it('refuses a wrong date and a range that ends before it starts', async () => {
    expect(await refused(api.get('/expenditure?to=2026-02-30'))).toEqual([
      'to must be a real date between 1900 and 2199, written as YYYY-MM-DD',
    ]);
    expect(
      await refused(api.get('/expenditure?from=2026-03-02&to=2026-03-01')),
    ).toEqual(['from must not be after to']);
  });

  it('needs a signed-in user', async () => {
    await request(app.getHttpServer()).get('/api/expenditure').expect(401);
  });
});
