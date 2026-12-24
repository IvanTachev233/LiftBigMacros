import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { addDays, daysBetween } from '../src/expenditure/day';
import { trendWeight } from '../src/expenditure/trend-weight';
import { createE2eApp, E2eUser, registerAndLogin } from './e2e-app';

interface WeighInBody {
  date: string;
  weightKg: number;
}

interface SeriesRow {
  date: string;
  scaleWeightKg: number | null;
  trendWeightKg: number | null;
}

// Weigh-ins and the weight series through HTTP and the real database. Every
// test has its own users; the weights are made up.
describe('Weigh-ins (e2e)', () => {
  let app: INestApplication<App>;
  let user: E2eUser;

  const call = (
    method: 'get' | 'put' | 'delete',
    path: string,
    as: E2eUser = user,
  ) =>
    request(app.getHttpServer())
      [method](`/api${path}`)
      .set('Authorization', `Bearer ${as.token}`);
  const save = (date: string, weightKg: unknown, as?: E2eUser) =>
    call('put', `/weigh-ins/${date}`, as).send({ weightKg });
  const list = async (query = '', as?: E2eUser) =>
    (await call('get', `/weigh-ins${query}`, as).expect(200))
      .body as WeighInBody[];
  const series = async (query = '', as?: E2eUser) =>
    (await call('get', `/weight-series${query}`, as).expect(200))
      .body as SeriesRow[];
  const messageOf = (res: request.Response) =>
    (res.body as { message: string | string[] }).message;

  beforeAll(async () => {
    app = await createE2eApp();
  });

  beforeEach(async () => {
    user = await registerAndLogin(app);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('saving', () => {
    it('answers the saved weigh-in and lists it', async () => {
      const res = await save('2026-03-01', 82.4).expect(200);

      expect(res.body).toEqual({ date: '2026-03-01', weightKg: 82.4 });
      expect(await list()).toEqual([{ date: '2026-03-01', weightKg: 82.4 }]);
    });

    it('replaces the first weigh-in of a day with the second', async () => {
      await save('2026-03-01', 82.4).expect(200);
      const second = await save('2026-03-01', 81.9).expect(200);

      expect(second.body).toEqual({ date: '2026-03-01', weightKg: 81.9 });
      expect(await list()).toEqual([{ date: '2026-03-01', weightKg: 81.9 }]);
    });

    it('leaves one weigh-in when several for a day arrive at once', async () => {
      const weights = [80, 80.1, 80.2, 80.3, 80.4, 80.5];
      const answers = await Promise.all(
        weights.map((kg) => save('2026-03-01', kg)),
      );

      expect(answers.map((res) => res.status)).toEqual(weights.map(() => 200));
      const saved = await list();
      expect(saved).toHaveLength(1);
      expect(weights).toContain(saved[0].weightKg);
    });

    it('takes any day, long ago or still to come', async () => {
      await save('2009-07-15', 71).expect(200);
      await save('2040-02-29', 75).expect(200);

      expect((await list()).map((w) => w.date)).toEqual([
        '2009-07-15',
        '2040-02-29',
      ]);
    });

    it('takes the limits themselves', async () => {
      await save('2026-03-01', 20).expect(200);
      await save('2026-03-02', 400).expect(200);
      expect((await list()).map((w) => w.weightKg)).toEqual([20, 400]);
    });

    it.each([19.9, 400.1, -80])(
      'refuses %d kg, saying the limits, and saves nothing',
      async (kg) => {
        const res = await save('2026-03-01', kg).expect(400);
        expect(messageOf(res)).toContain('A weigh-in is between 20 and 400 kg');
        expect(await list()).toEqual([]);
      },
    );

    it.each([82.45, 0.0000001, -1e-7, '82.4', null, undefined])(
      'refuses %p, saying what a weigh-in is',
      async (kg) => {
        const res = await save('2026-03-01', kg).expect(400);
        expect(messageOf(res)).toContain(
          'A weigh-in is a number with at most one decimal place',
        );
        expect(await list()).toEqual([]);
      },
    );

    it('keeps the earlier weigh-in when the second is refused', async () => {
      await save('2026-03-01', 82.4).expect(200);
      await save('2026-03-01', 500).expect(400);
      expect(await list()).toEqual([{ date: '2026-03-01', weightKg: 82.4 }]);
    });
  });

  it('lists in date order, within the bounds, which are included', async () => {
    await save('2026-03-03', 81.8).expect(200);
    await save('2026-03-01', 82.4).expect(200);
    await save('2026-03-05', 81.5).expect(200);
    const dates = async (query: string) =>
      (await list(query)).map((w) => w.date);

    expect(await dates('')).toEqual(['2026-03-01', '2026-03-03', '2026-03-05']);
    expect(await dates('?from=2026-03-03')).toEqual([
      '2026-03-03',
      '2026-03-05',
    ]);
    expect(await dates('?to=2026-03-03')).toEqual(['2026-03-01', '2026-03-03']);
    expect(await dates('?from=2026-03-02&to=2026-03-04')).toEqual([
      '2026-03-03',
    ]);
  });

  describe('deleting', () => {
    it('removes that day only', async () => {
      await save('2026-03-01', 82.4).expect(200);
      await save('2026-03-02', 82.1).expect(200);

      const res = await call('delete', '/weigh-ins/2026-03-01').expect(204);

      expect(res.text).toBe('');
      expect(await list()).toEqual([{ date: '2026-03-02', weightKg: 82.1 }]);
    });

    it('is a 404 when the day no longer has one', async () => {
      await save('2026-03-01', 82.4).expect(200);
      await call('delete', '/weigh-ins/2026-03-01').expect(204);

      const res = await call('delete', '/weigh-ins/2026-03-01').expect(404);
      expect(messageOf(res)).toBe('There is no weigh-in on 2026-03-01');
    });
  });

  describe('the weight series', () => {
    const WEIGH_INS: [string, number][] = [
      ['2026-02-20', 80],
      ['2026-02-21', 81.2],
      ['2026-02-23', 79.6],
      ['2026-03-04', 78.9],
      ['2026-03-05', 79.3],
    ];

    // What the engine gives for every day from the first weigh-in to `to`
    const engineSeries = (to: string): SeriesRow[] => {
      const [first] = WEIGH_INS[0];
      const kg = new Map(WEIGH_INS);
      const days = Array.from(
        { length: daysBetween(first, to) + 1 },
        (_, i) => {
          const date = addDays(first, i);
          return { date, scaleWeightKg: kg.get(date) ?? null };
        },
      );
      const trend = trendWeight(days);
      return days.map((day, i) => ({ ...day, trendWeightKg: trend[i] }));
    };

    beforeEach(async () => {
      for (const [date, kg] of WEIGH_INS) await save(date, kg).expect(200);
    });

    it("has a row for each day, with the engine's trend", async () => {
      const rows = await series('?from=2026-02-20&to=2026-03-08');

      expect(rows).toHaveLength(17);
      expect(rows).toEqual(engineSeries('2026-03-08'));
    });

    it('has the same trend when it starts after the first weigh-in', async () => {
      const rows = await series('?from=2026-03-03&to=2026-03-06');

      expect(rows).toHaveLength(4);
      expect(rows).toEqual(engineSeries('2026-03-06').slice(-4));
    });

    it('is not changed by weigh-ins after its end', async () => {
      const before = await series('?from=2026-02-20&to=2026-03-08');
      await save('2026-03-09', 120).expect(200);
      expect(await series('?from=2026-02-20&to=2026-03-08')).toEqual(before);
    });

    it('runs from the first weigh-in to the last without bounds', async () => {
      expect(await series()).toEqual(engineSeries('2026-03-05'));
    });

    it('covers at most 7,320 days', async () => {
      const longest = await series('?from=2006-02-20&to=2026-03-06');
      expect(longest).toHaveLength(7320);

      const res = await call(
        'get',
        '/weight-series?from=2006-02-19&to=2026-03-06',
      ).expect(400);
      expect(messageOf(res)).toBe(
        'A weight series covers at most 7320 days; 2006-02-19 to 2026-03-06 is 7321',
      );
    });

    it('without a start, has the last 7,320 days of a longer history', async () => {
      await save('1950-01-01', 60).expect(200);
      const rows = await series();
      expect(rows).toHaveLength(7320);
      expect(rows.at(-1)?.date).toBe('2026-03-05');
    });

    it('follows a changed and a deleted weigh-in', async () => {
      await save('2026-02-21', 80).expect(200);
      await call('delete', '/weigh-ins/2026-02-23').expect(204);

      expect(await series('?from=2026-02-20&to=2026-02-23')).toEqual([
        { date: '2026-02-20', scaleWeightKg: 80, trendWeightKg: 80 },
        { date: '2026-02-21', scaleWeightKg: 80, trendWeightKg: 80 },
        { date: '2026-02-22', scaleWeightKg: null, trendWeightKg: 80 },
        { date: '2026-02-23', scaleWeightKg: null, trendWeightKg: 80 },
      ]);
    });
  });

  it('refuses a date that is not in the calendar, on every route', async () => {
    const answers = [
      ['date', await save('2026-02-30', 80)],
      ['date', await call('delete', '/weigh-ins/2026-02-30')],
      ['from', await call('get', '/weigh-ins?from=2026-02-30')],
      ['to', await call('get', '/weigh-ins?to=yesterday')],
      ['from', await call('get', '/weight-series?from=0000-01-01')],
      ['to', await call('get', '/weight-series?to=2026-02-30')],
    ] as const;

    for (const [name, res] of answers) {
      expect(res.status).toBe(400);
      expect(messageOf(res)).toEqual([
        `${name} must be a real date between 1900 and 2199, written as YYYY-MM-DD`,
      ]);
    }
  });

  it('refuses a range that ends before it starts', async () => {
    for (const path of ['/weigh-ins', '/weight-series']) {
      const res = await call(
        'get',
        `${path}?from=2026-03-02&to=2026-03-01`,
      ).expect(400);
      expect(messageOf(res)).toEqual(['from must not be after to']);
    }
  });

  describe('two users', () => {
    let other: E2eUser;

    beforeEach(async () => {
      other = await registerAndLogin(app);
      await save('2026-03-01', 82.4).expect(200);
      await save('2026-03-01', 60, other).expect(200);
      await save('2026-03-02', 60.5, other).expect(200);
    });

    it('each see their own weigh-ins and series', async () => {
      expect(await list()).toEqual([{ date: '2026-03-01', weightKg: 82.4 }]);
      expect(await list('', other)).toEqual([
        { date: '2026-03-01', weightKg: 60 },
        { date: '2026-03-02', weightKg: 60.5 },
      ]);
      expect(await series('?from=2026-03-01&to=2026-03-02')).toEqual([
        { date: '2026-03-01', scaleWeightKg: 82.4, trendWeightKg: 82.4 },
        { date: '2026-03-02', scaleWeightKg: null, trendWeightKg: 82.4 },
      ]);
    });

    it("cannot delete or replace each other's", async () => {
      await call('delete', '/weigh-ins/2026-03-02').expect(404);
      await call('delete', '/weigh-ins/2026-03-01').expect(204);
      await save('2026-03-02', 90).expect(200);

      expect(await list('', other)).toEqual([
        { date: '2026-03-01', weightKg: 60 },
        { date: '2026-03-02', weightKg: 60.5 },
      ]);
    });

    it('lose their weigh-ins with their account, and only theirs', async () => {
      const dataSource = app.get(DataSource);
      await dataSource.query('DELETE FROM "user" WHERE "id" = $1', [user.id]);

      const rows: { userId: string }[] = await dataSource.query(
        'SELECT "userId" FROM "weigh_in"',
      );
      const owners = rows.map((row) => row.userId);
      expect(owners).not.toContain(user.id);
      expect(owners).toContain(other.id);
    });
  });

  it('needs a signed-in user', async () => {
    const server = app.getHttpServer();
    await request(server).get('/api/weigh-ins').expect(401);
    await request(server).get('/api/weight-series').expect(401);
    await request(server).delete('/api/weigh-ins/2026-03-01').expect(401);
    await request(server)
      .put('/api/weigh-ins/2026-03-01')
      .send({ weightKg: 80 })
      .expect(401);
  });
});
