import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { weekBefore } from '../src/check-ins/check-in';
import { datesIn } from '../src/common/series-range';
import { addDays } from '../src/expenditure/day';
import { answerAfter, Api, apiFor, refused } from './api-call';
import { createE2eApp, E2eUser, registerAndLogin } from './e2e-app';

interface CheckInBody {
  weekStartsOn: string;
  weekEndsOn: string;
  days: { date: string; state: string }[];
  usableDays: number;
  progress: Record<string, unknown>;
  suggestion: {
    kind: string;
    targets: { kcal: number };
    warnings: { line: string; message: string }[];
  } | null;
  noSuggestion: { reason: string; message: string }[];
}

// A check-in is answered on the user's today, so which weekday that is depends
// on the day of the run; the unit tests go through the weekdays.
const TODAY = new Date().toISOString().slice(0, 10);
const { from: MONDAY, to: SUNDAY } = weekBefore(TODAY);
const WEEK = datesIn({ from: MONDAY, to: SUNDAY });
const FIRST = addDays(TODAY, -21);
const LONG_AGO = addDays(TODAY, -40);

// The spec's example, 30 on the first day: 2,759 kcal at 80 kg. Eating that
// much at a steady weight keeps the estimate there.
const BODY = {
  sex: 'MALE',
  yearOfBirth: Number(FIRST.slice(0, 4)) - 30,
  heightCm: 180,
  activityLevel: 'MODERATELY_ACTIVE',
};
const LOSE = {
  kind: 'LOSE',
  targetWeightKg: 75,
  speedKgPerWeek: 0.5,
  macroStyle: 'HIGH_CARB',
  proteinGPerKg: null as number | null,
  fatPercent: null as number | null,
};
const LOSE_TARGETS = { kcal: 2200, proteinG: 160, fatG: 50, carbsG: 280 };
const OLD_TARGETS = { kcal: 2300, proteinG: 150, fatG: 50, carbsG: 310 };
const THIS_WEEK = { weekStartsOn: MONDAY };
const ACCEPTED = {
  ...THIS_WEEK,
  kind: 'LOSE',
  kcal: 2200,
  warningLines: [] as string[],
};
const TO_MAINTAIN = { ...ACCEPTED, kind: 'MAINTAIN', kcal: 2750 };

// The weekly check-in through HTTP and the real database. Every test has its
// own users; the figures are made up.
describe('Weekly check-in (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let user: E2eUser;
  let api: Api;

  const waiting = async (as = api) =>
    (
      (await as.get(`/check-ins/${TODAY}`).expect(200)).body as {
        checkIn: CheckInBody | null;
      }
    ).checkIn;
  const bodyOf = async (sent: request.Test) =>
    (await sent.expect(200)).body as unknown;
  const accept = (body: object = ACCEPTED, as = api) =>
    as.post(`/check-ins/${TODAY}/accept`, body);
  const decline = (body: object = THIS_WEEK, as = api) =>
    as.post(`/check-ins/${TODAY}/decline`, body);
  const goalOn = async (date: string, as = api) =>
    (await as.get(`/goals/${date}`).expect(200)).body as unknown;
  const eat = (date: string, kcal: number, as = api) =>
    as
      .post('/log-entries/quick-add', { date, time: '12:00', kcal })
      .expect(201);
  const mark = (date: string) =>
    api.put(`/days/${date}/partly-logged`, { partlyLogged: true }).expect(200);

  // A goal can't be saved for a past day, so this one is put there
  const hadGoal = async (goal: Partial<typeof LOSE> = {}, owner = user) => {
    const saved = { ...LOSE, ...goal };
    await dataSource.query(
      `INSERT INTO "goal" ("userId", "startsOn", "since", "kind",
         "targetWeightKg", "speedKgPerWeek", "macroStyle", "proteinGPerKg",
         "fatPercent")
       VALUES ($1, $2, $2, $3, $4, $5, $6, $7, $8)`,
      [
        owner.id,
        LONG_AGO,
        saved.kind,
        saved.targetWeightKg,
        saved.speedKgPerWeek,
        saved.macroStyle,
        saved.proteinGPerKg,
        saved.fatPercent,
      ],
    );
    await dataSource.query(
      `INSERT INTO "daily_target"
         ("userId", "startsOn", "kcal", "proteinG", "fatG", "carbsG")
       VALUES ($1, $2, 2300, 150, 50, 310)`,
      [owner.id, LONG_AGO],
    );
  };
  // Three weeks of weigh-ins and of food, up to yesterday, and one today
  const logged = async (as = api) => {
    await as.put('/users/me/body-data', BODY).expect(200);
    for (const date of datesIn({ from: FIRST, to: TODAY })) {
      await as.put(`/weigh-ins/${date}`, { weightKg: 80 }).expect(200);
      if (date !== TODAY) await eat(date, 2759, as);
    }
  };
  const rowsOf = (table: string): Promise<unknown[]> =>
    dataSource.query(`SELECT * FROM "${table}" WHERE "userId" = $1`, [user.id]);

  beforeAll(async () => {
    app = await createE2eApp();
    dataSource = app.get(DataSource);
  });

  beforeEach(async () => {
    user = await registerAndLogin(app);
    api = apiFor(app, user);
  });

  afterAll(async () => {
    await app.close();
  });

  it('waits only once a goal held in the week', async () => {
    expect(await waiting()).toBeNull();
    await logged();
    expect(await waiting()).toBeNull();

    await api.put(`/goals/${TODAY}`, LOSE).expect(200);

    // Today is after that week
    expect(await waiting()).toBeNull();
    for (const answer of [accept(), decline()]) {
      expect(await refused(answer, 409)).toBe(
        'There is no check-in to answer for this week',
      );
    }
  });

  describe('with a goal and a logged week', () => {
    beforeEach(async () => {
      await logged();
      await hadGoal();
    });

    it('shows the week, its progress and a suggestion', async () => {
      const checkIn = await waiting();

      expect(checkIn).toMatchObject({
        weekStartsOn: MONDAY,
        weekEndsOn: SUNDAY,
        days: WEEK.map((date) => ({ date, state: 'LOGGED' })),
        usableDays: 7,
        progress: {
          from: MONDAY,
          plannedChangeKg: -0.5,
          averageIntakeKcal: 2759,
          averageTargetKcal: 2300,
          expenditure: { date: TODAY },
        },
        suggestion: { kind: 'LOSE', targets: LOSE_TARGETS, warnings: [] },
        noSuggestion: [],
      });
      expect(checkIn?.progress.trendChangeKg).toBeCloseTo(0, 6);
      const { expenditure } = checkIn!.progress as {
        expenditure: { estimateKcal: number };
      };
      expect(expenditure.estimateKcal).toBeCloseTo(2759, 0);
    });

    it('counts imported days, and leaves out those marked by either', async () => {
      const [entered, byUser, imported, byExport, nothing] = WEEK;
      await dataSource.query(
        `DELETE FROM "log_entry" WHERE "userId" = $1 AND "date" = ANY($2)`,
        [user.id, [imported, byExport, nothing]],
      );
      await dataSource.query(
        `INSERT INTO "imported_day" ("userId", "date", "kcal", "partlyLogged")
         VALUES ($1, $2, 100, true), ($1, $3, 2000, false),
                ($1, $4, 900, true), ($1, $5, 0, false)`,
        [user.id, entered, imported, byExport, nothing],
      );
      await mark(byUser);

      const checkIn = await waiting();

      expect(checkIn?.days.map(({ state }) => state)).toEqual([
        // Its own entries count, not what was imported
        'LOGGED',
        'PARTLY_LOGGED',
        'LOGGED',
        'PARTLY_LOGGED',
        'EMPTY',
        'LOGGED',
        'LOGGED',
      ]);
      expect(checkIn).toMatchObject({ usableDays: 4 });
      expect(checkIn?.progress.averageIntakeKcal).toBe((3 * 2759 + 2000) / 4);
    });

    it('makes no suggestion from fewer than 4 usable days', async () => {
      for (const date of WEEK.slice(0, 4)) await mark(date);

      const checkIn = await waiting();

      expect(checkIn).toMatchObject({ usableDays: 3, suggestion: null });
      expect(checkIn?.noSuggestion).toContainEqual({
        reason: 'FEW_USABLE_DAYS',
        message:
          'A suggestion needs at least 4 usable days in the week, and this one has 3',
      });
      expect(await refused(accept(), 409)).toBe(
        'The suggestion has changed; look at it again',
      );
      expect(await waiting()).toEqual(checkIn);

      await decline().expect(204);
      expect(await waiting()).toBeNull();
    });

    it('makes no suggestion while the estimate is on pause', async () => {
      // One weigh-in is left in the last 14 days
      await dataSource.query(
        `DELETE FROM "weigh_in"
         WHERE "userId" = $1 AND "date" BETWEEN $2 AND $3`,
        [user.id, addDays(TODAY, -13), addDays(TODAY, -1)],
      );

      expect(await waiting()).toMatchObject({
        usableDays: 7,
        suggestion: null,
        noSuggestion: [{ reason: 'ON_PAUSE' }],
      });
    });

    it('still answers when every weigh-in was deleted', async () => {
      await dataSource.query('DELETE FROM "weigh_in" WHERE "userId" = $1', [
        user.id,
      ]);

      expect(await waiting()).toMatchObject({
        usableDays: 7,
        progress: { trendChangeKg: null, expenditure: null },
        suggestion: null,
        noSuggestion: [{ reason: 'ON_PAUSE' }],
      });
    });

    it('accepting writes the targets from that day on', async () => {
      const goal = { startsOn: LONG_AGO, since: LONG_AGO, ...LOSE };
      const now = {
        goal,
        targets: { startsOn: TODAY, ...LOSE_TARGETS },
      };

      expect(await bodyOf(accept())).toEqual(now);
      expect(await goalOn(TODAY)).toEqual(now);
      expect(await goalOn(addDays(TODAY, 30))).toEqual(now);
      expect(await goalOn(addDays(TODAY, -1))).toEqual({
        goal,
        targets: { startsOn: LONG_AGO, ...OLD_TARGETS },
      });
      expect(await waiting()).toBeNull();
    });

    it('declining writes no targets', async () => {
      const before = [await rowsOf('goal'), await rowsOf('daily_target')];

      await decline().expect(204);

      expect([await rowsOf('goal'), await rowsOf('daily_target')]).toEqual(
        before,
      );
      expect(await waiting()).toBeNull();
    });

    it('waits until it is answered, and is answered once', async () => {
      const first = await waiting();
      expect(first).not.toBeNull();
      expect(await waiting()).toEqual(first);

      await decline().expect(204);

      for (const again of [accept(), decline()]) {
        expect(await refused(again, 409)).toBe(
          'There is no check-in to answer for this week',
        );
      }
      // As text: the driver would make a Date in this machine's time zone of it
      expect(
        await dataSource.query(
          `SELECT "weekStartsOn"::text, "answer" FROM "check_in"
           WHERE "userId" = $1`,
          [user.id],
        ),
      ).toEqual([{ weekStartsOn: MONDAY, answer: 'DECLINED' }]);
    });

    it('takes one of several answers that arrive at once', async () => {
      const answers = await Promise.all(
        [accept(), decline(), accept(), decline(), accept()].map((sent) =>
          sent.then(({ status }) => status),
        ),
      );

      expect(answers.filter((status) => status !== 409)).toHaveLength(1);
      expect(await rowsOf('check_in')).toHaveLength(1);
    });

    it('keeps one a week in the database too', async () => {
      const insert = () =>
        dataSource.query(
          `INSERT INTO "check_in" ("userId", "weekStartsOn", "answer")
           VALUES ($1, $2, 'DECLINED')`,
          [user.id, MONDAY],
        );
      await insert();
      await expect(insert()).rejects.toThrow('duplicate key');
    });

    it('is not closed by the answer of another week', async () => {
      await dataSource.query(
        `INSERT INTO "check_in" ("userId", "weekStartsOn", "answer")
         VALUES ($1, $2, 'ACCEPTED')`,
        [user.id, addDays(MONDAY, -7)],
      );
      expect(await waiting()).not.toBeNull();
    });

    it('refuses an answer to what is no longer shown', async () => {
      const nothing = 'There is no check-in to answer for this week';
      const changed = 'The suggestion has changed; look at it again';
      const lastWeek = { weekStartsOn: addDays(MONDAY, -7) };
      expect(await refused(accept({ ...ACCEPTED, ...lastWeek }), 409)).toBe(
        nothing,
      );
      expect(await refused(decline(lastWeek), 409)).toBe(nothing);
      expect(await refused(accept({ ...ACCEPTED, kcal: 2225 }), 409)).toBe(
        changed,
      );
      expect(
        await refused(accept({ ...ACCEPTED, kind: 'MAINTAIN' }), 409),
      ).toBe(changed);

      expect(await waiting()).not.toBeNull();
      expect(await goalOn(TODAY)).toMatchObject({ targets: OLD_TARGETS });
    });

    it('refuses it too when the goal changes at that moment', async () => {
      const res = await answerAfter(
        app,
        'SELECT 1 FROM "user" WHERE "id" = $1 FOR NO KEY UPDATE',
        user.id,
        accept(),
        `UPDATE "goal" SET "speedKgPerWeek" = 0.25 WHERE "userId" = $1`,
      );

      expect(res.status).toBe(409);
      expect(await waiting()).toMatchObject({
        // 2,759 - 275
        suggestion: { targets: { kcal: 2475 } },
      });
    });

    it('goes by a goal changed since the week ended', async () => {
      await api
        .put(`/goals/${TODAY}`, { ...LOSE, speedKgPerWeek: 0.25 })
        .expect(200);

      expect(await waiting()).toMatchObject({
        progress: { plannedChangeKg: -0.5 },
        suggestion: { targets: { kcal: 2475 } },
      });
    });

    it('waits a day when the newest goal starts tomorrow', async () => {
      // Saved further east, where it was a day later
      await api.put(`/goals/${addDays(TODAY, 1)}`, LOSE).expect(200);

      expect(await waiting()).toBeNull();
      expect(await refused(accept(), 409)).toBe(
        'There is no check-in to answer for this week',
      );
      expect(await rowsOf('check_in')).toEqual([]);
    });

    it('repeats no warning that came with the goal', async () => {
      const fast = { ...LOSE, speedKgPerWeek: 1.2 };
      expect(await bodyOf(api.put(`/goals/${TODAY}`, fast))).toMatchObject({
        warnings: [{}, {}, {}],
      });

      expect(await waiting()).toMatchObject({
        suggestion: { targets: { kcal: 1450 }, warnings: [] },
      });
    });

    it("uses and changes nothing of another user's", async () => {
      const other = await registerAndLogin(app);
      const theirs = apiFor(app, other);
      expect(await waiting(theirs)).toBeNull();
      await logged(theirs);
      await hadGoal({}, other);

      await accept(ACCEPTED, theirs).expect(200);

      expect(await waiting(theirs)).toBeNull();
      expect(await waiting()).not.toBeNull();
      expect(await goalOn(TODAY)).toMatchObject({ targets: OLD_TARGETS });
    });

    it('loses it with the account', async () => {
      await decline().expect(204);
      await dataSource.query('DELETE FROM "user" WHERE "id" = $1', [user.id]);
      expect(await rowsOf('check_in')).toEqual([]);
    });
  });

  it('repeats a warning until it is accepted once', async () => {
    await logged();
    await hadGoal({ speedKgPerWeek: 1.2 });
    const linesNow = async () =>
      (await waiting())?.suggestion?.warnings.map(({ line }) => line);
    const warningLines = [
      'LOSING_FAST',
      'FAR_BELOW_EXPENDITURE',
      'LOW_CALORIES',
    ];
    expect(await linesNow()).toEqual(warningLines);

    // Only what the user saw can be accepted
    for (const seen of [[], warningLines.slice(1)]) {
      expect(
        await refused(
          accept({ ...ACCEPTED, kcal: 1450, warningLines: seen }),
          409,
        ),
      ).toBe('The suggestion has changed; look at it again');
    }
    expect(await linesNow()).toEqual(warningLines);

    await accept({ ...ACCEPTED, kcal: 1450, warningLines }).expect(200);

    // As if it were the next week's
    await dataSource.query('DELETE FROM "check_in" WHERE "userId" = $1', [
      user.id,
    ]);
    expect(await linesNow()).toEqual([]);
  });

  it('proposes to maintain at the target weight, and accepting does', async () => {
    const own = { macroStyle: 'CUSTOM', proteinGPerKg: 1.5, fatPercent: 30 };
    await logged();
    await hadGoal({ ...own, targetWeightKg: 80 });
    // 825 / 9 = 91.7; (2,750 - 480 - 810) / 4 = 365
    const targets = { kcal: 2750, proteinG: 120, fatG: 90, carbsG: 365 };
    expect(await waiting()).toMatchObject({
      suggestion: { kind: 'MAINTAIN', targets, warnings: [] },
    });
    const maintain = {
      startsOn: TODAY,
      since: TODAY,
      kind: 'MAINTAIN',
      targetWeightKg: 80,
      speedKgPerWeek: null,
      ...own,
    };

    const now = { goal: maintain, targets: { startsOn: TODAY, ...targets } };
    expect(await bodyOf(accept(TO_MAINTAIN))).toEqual(now);
    expect(await goalOn(TODAY)).toEqual(now);
    // The past keeps the goal it had
    expect(await goalOn(addDays(TODAY, -1))).toMatchObject({
      goal: { kind: 'LOSE', targetWeightKg: 80 },
      targets: OLD_TARGETS,
    });
  });

  it('maintains in place of a goal saved that same day', async () => {
    await logged();
    await hadGoal();
    await api.put(`/goals/${TODAY}`, { ...LOSE, targetWeightKg: 80 });

    await accept(TO_MAINTAIN).expect(200);

    expect(await goalOn(TODAY)).toMatchObject({
      goal: { startsOn: TODAY, kind: 'MAINTAIN', targetWeightKg: 80 },
      targets: { startsOn: TODAY, kcal: 2750 },
    });
    expect(await rowsOf('goal')).toHaveLength(2);
  });

  it('refuses a wrong date and a wrong answer', async () => {
    const realDate =
      'must be a real date between 1900 and 2199, written as YYYY-MM-DD';
    expect(await refused(api.get('/check-ins/2026-02-30'))).toEqual([
      `date ${realDate}`,
    ]);
    for (const date of [LONG_AGO, addDays(TODAY, 3)]) {
      const message = [`A check-in is done today, not on ${date}`];
      expect(await refused(api.get(`/check-ins/${date}`))).toEqual(message);
      expect(
        await refused(api.post(`/check-ins/${date}/accept`, ACCEPTED)),
      ).toEqual(message);
      expect(
        await refused(api.post(`/check-ins/${date}/decline`, THIS_WEEK)),
      ).toEqual(message);
    }
    expect(await refused(decline({}))).toEqual([`weekStartsOn ${realDate}`]);
    expect(
      await refused(
        accept({
          ...THIS_WEEK,
          kind: 'BULK',
          kcal: 2200.5,
          warningLines: ['HUNGRY'],
        }),
      ),
    ).toEqual([
      'A goal is to gain, lose or maintain weight',
      'Calories are a whole number',
      'warningLines must be 0 to 4 different warning lines',
    ]);
  });

  it('needs a signed-in user', async () => {
    const server = app.getHttpServer();
    const path = `/api/check-ins/${TODAY}`;
    await request(server).get(path).expect(401);
    await request(server).post(`${path}/accept`).send(ACCEPTED).expect(401);
    await request(server).post(`${path}/decline`).send(THIS_WEEK).expect(401);
  });
});
