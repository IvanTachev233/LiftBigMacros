import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { addDays } from '../src/expenditure/day';
import { withRows } from '../src/history-import/testing/crafted-workbook';
import {
  buildExport,
  buildFullExport,
  type FixtureRow,
} from '../src/history-import/testing/export-fixture';
import { answerAfter, Api, apiFor, EntryBody, messageOf } from './api-call';
import { createE2eApp, E2eUser, registerAndLogin } from './e2e-app';

interface PartBody {
  added: number;
  updated: number;
  unchanged: number;
  kept: number;
  leftOut: { date: string; reason: string }[];
}

interface ImportBody {
  weighIns: PartBody;
  days: PartBody;
}

/** One made-up day of the export; what is left out has no row on its sheet */
interface FileDay {
  day: number;
  kg?: number | string;
  kcal?: number;
  mark?: 'Yes' | 'No';
}

const NONE = { added: 0, updated: 0, unchanged: 0, kept: 0, leftOut: [] };
// Excel's day count: 46023 is 1 January 2026, day 1 here
const FIRST = '2026-01-01';
const dateOf = (day: number) => addDays(FIRST, day - 1);
const serialOf = (day: number) => ({ serial: 46022 + day });

/** A full export of these days, with the other app's own figures on each */
function exportOf(...days: FileDay[]): Buffer {
  const rows = (
    has: (day: FileDay) => boolean,
    cells: (day: FileDay) => FixtureRow,
  ) =>
    days.filter(has).map((day) => ({ Date: serialOf(day.day), ...cells(day) }));
  return buildFullExport({
    rows: {
      'Calories & Macros': rows(
        ({ kcal }) => kcal !== undefined,
        ({ kcal = 0 }) => ({
          'Calories (kcal)': kcal,
          'Protein (g)': kcal && 120,
          'Fat (g)': kcal && 60.5,
          'Carbs (g)': kcal && 240,
        }),
      ),
      'Scale Weight': rows(
        ({ kg }) => kg !== undefined,
        ({ kg = null }) => ({ 'Weight (kg)': kg }),
      ),
      'Weight Trend': rows(
        () => true,
        () => ({ 'Trend Weight (kg)': 77.77 }),
      ),
      Expenditure: rows(
        () => true,
        () => ({ Expenditure: 3333 }),
      ),
      'Partial Logging': rows(
        ({ mark }) => mark !== undefined,
        ({ mark = null }) => ({ 'Partial Logging': mark }),
      ),
    },
  });
}

// Weigh-ins and day totals from the current app's export, through HTTP and the
// real database. Every test has its own users; all figures are made up.
describe('Import of the history (e2e)', () => {
  let app: INestApplication<App>;
  let user: E2eUser;
  let api: Api;

  const send = (file: Buffer, unmarkedDays?: string, { token } = user) => {
    const sent = request(app.getHttpServer())
      .post('/api/imports/history')
      .set('Authorization', `Bearer ${token}`);
    if (unmarkedDays !== undefined) {
      void sent.field('unmarkedDays', unmarkedDays);
    }
    return sent.attach('file', file, 'export.xlsx');
  };
  const imported = async (...sent: Parameters<typeof send>) =>
    (await send(...sent).expect(201)).body as ImportBody;
  const importDays = (...days: FileDay[]) => imported(exportOf(...days));

  // With xmin, which changes with every write of a row, also of equal values
  const stored = async ({ id } = user) => {
    const rows = (table: string) =>
      app
        .get(DataSource)
        .query<Record<string, unknown>[]>(
          `SELECT *, xmin, to_char("date", 'YYYY-MM-DD') AS "date" FROM "${table}" AS "row" WHERE "userId" = $1 ORDER BY "row"."date"`,
          [id],
        );
    return {
      weighIns: await rows('weigh_in'),
      days: await rows('imported_day'),
    };
  };
  const weights = async () =>
    (await api.get('/weigh-ins').expect(200)).body as {
      date: string;
      weightKg: number;
    }[];
  const eat = async (day: number, kcal: number) =>
    (
      await api
        .post('/log-entries/quick-add', {
          date: dateOf(day),
          time: '12:00',
          kcal,
        })
        .expect(201)
    ).body as EntryBody;
  const mark = (day: number, partlyLogged: boolean) =>
    api.put(`/days/${dateOf(day)}/partly-logged`, { partlyLogged }).expect(200);

  /** Average intake over the usable days among the 7 before this one */
  const eatenBefore = async (day: number) => {
    const { days } = (
      await api.get(`/expenditure?to=${dateOf(day)}`).expect(200)
    ).body as {
      days: { estimateKcal: number; energyBalanceKcal: number | null }[];
    };
    const { estimateKcal, energyBalanceKcal } = days[days.length - 1];
    return energyBalanceKcal === null
      ? null
      : Math.round((energyBalanceKcal + estimateKcal) * 1000) / 1000;
  };

  beforeAll(async () => {
    app = await createE2eApp();
  });

  beforeEach(async () => {
    user = await registerAndLogin(app);
    api = apiFor(app, user);
    await api
      .put('/users/me/body-data', {
        sex: 'MALE',
        yearOfBirth: 1996,
        heightCm: 180,
        activityLevel: 'MODERATELY_ACTIVE',
      })
      .expect(200);
  });

  afterAll(async () => {
    await app.close();
  });

  it('saves weigh-ins and day totals, which the estimate uses', async () => {
    const answer = await importDays(
      { day: 1, kg: 80, kcal: 2000, mark: 'No' },
      { day: 2, kcal: 2400, mark: 'No' },
      { day: 3, kg: 79.85 },
    );

    expect(answer).toEqual({
      weighIns: { ...NONE, added: 2 },
      days: { ...NONE, added: 2 },
    });
    expect(await weights()).toEqual([
      { date: dateOf(1), weightKg: 80 },
      { date: dateOf(3), weightKg: 79.9 },
    ]);
    expect(await eatenBefore(3)).toBe(2200);
  });

  it("stores nothing of the other app's expenditure and trend", async () => {
    await importDays({ day: 1, kg: 80, kcal: 2000, mark: 'No' });

    const { weighIns, days } = await stored();

    const row = {
      id: expect.any(String) as string,
      xmin: expect.any(String) as string,
      userId: user.id,
      date: dateOf(1),
    };
    expect(weighIns).toEqual([{ ...row, weightKg: '80.0', imported: true }]);
    expect(days).toEqual([
      {
        ...row,
        kcal: '2000.0',
        proteinG: '120.0',
        fatG: '60.5',
        carbsG: '240.0',
        partlyLogged: false,
      },
    ]);
  });

  describe('days the export has no mark for', () => {
    const file = exportOf(
      { day: 1, kg: 80, kcal: 1000 },
      { day: 2, kcal: 1400 },
      { day: 3, kcal: 2400, mark: 'No' },
      { day: 4, kcal: 9000, mark: 'Yes' },
    );

    it('are asked about once, and nothing is saved before the answer', async () => {
      const res = await send(file);

      expect(res.status).toBe(400);
      expect(res.body).toEqual({
        statusCode: 400,
        code: 'UNMARKED_DAYS',
        message:
          "The export doesn't say for 2 days whether they were partly logged. Say how they count.",
        days: 2,
      });
      expect(await stored()).toEqual({ weighIns: [], days: [] });
    });

    it('all count when they were logged in full', async () => {
      await send(file, 'FULLY_LOGGED').expect(201);

      expect(await eatenBefore(5)).toBe(1600);
    });

    it('are all left out when they were partly logged', async () => {
      await send(file, 'PARTLY_LOGGED').expect(201);

      expect(await eatenBefore(5)).toBe(2400);
    });

    it('count anew when the same file comes with the other answer', async () => {
      await send(file, 'PARTLY_LOGGED').expect(201);
      const { days } = await imported(file, 'FULLY_LOGGED');

      expect(days).toEqual({
        ...NONE,
        updated: 2,
        unchanged: 2,
      });
      expect(await eatenBefore(5)).toBe(1600);
    });

    it('need one of the two answers', async () => {
      const res = await send(file, 'MAYBE');

      expect(res.status).toBe(400);
      expect(messageOf(res)).toEqual([
        'unmarkedDays must be FULLY_LOGGED or PARTLY_LOGGED',
      ]);
      expect(await stored()).toEqual({ weighIns: [], days: [] });
    });
  });

  it('changes nothing when the same file comes again', async () => {
    const file = exportOf(
      { day: 1, kg: 80.25, kcal: 2000.44 },
      { day: 2, kg: 79.8, kcal: 0 },
      { day: 3, kcal: 1500, mark: 'Yes' },
    );
    await send(file, 'FULLY_LOGGED').expect(201);
    const before = await stored();

    expect(await imported(file, 'FULLY_LOGGED')).toEqual({
      weighIns: { ...NONE, unchanged: 2 },
      days: { ...NONE, unchanged: 3 },
    });
    expect(await stored()).toEqual(before);
  });

  it('updates what it imported from a newer file, and keeps what that lacks', async () => {
    await importDays(
      { day: 1, kg: 80, kcal: 2000, mark: 'No' },
      { day: 2, kg: 79, kcal: 2100, mark: 'No' },
      { day: 3, kg: 79, kcal: 2200, mark: 'No' },
    );

    const answer = await importDays(
      { day: 2, kg: 78.5, kcal: 2500, mark: 'No' },
      { day: 3, kg: 79, kcal: 2200, mark: 'Yes' },
      { day: 4, kg: 78, kcal: 1800, mark: 'No' },
    );

    expect(answer).toEqual({
      weighIns: { ...NONE, added: 1, updated: 1, unchanged: 1 },
      days: { ...NONE, added: 1, updated: 2 },
    });
    expect((await weights()).map(({ weightKg }) => weightKg)).toEqual([
      80, 78.5, 79, 78,
    ]);
    expect(await eatenBefore(5)).toBe(2100);
  });

  describe('what was entered in Macros', () => {
    it('stays: a weigh-in, also one changed after it was imported', async () => {
      await importDays({ day: 1, kg: 80 }, { day: 2, kg: 80 });
      await api.put(`/weigh-ins/${dateOf(2)}`, { weightKg: 81 }).expect(200);
      await api.put(`/weigh-ins/${dateOf(3)}`, { weightKg: 82 }).expect(200);
      const { weighIns: before } = await stored();

      const { weighIns } = await importDays(
        { day: 1, kg: 80 },
        { day: 2, kg: 70 },
        { day: 3, kg: 70 },
      );

      expect(weighIns).toEqual({ ...NONE, unchanged: 1, kept: 2 });
      expect((await stored()).weighIns).toEqual(before);
    });

    it('stays: a day with entries, which gets no total', async () => {
      await eat(1, 1500);
      const before = (await api.get(`/days/${dateOf(1)}`)).body as object;

      const { days, weighIns } = await importDays({
        day: 1,
        kg: 80,
        kcal: 3000,
        mark: 'No',
      });

      expect(days).toEqual({ ...NONE, kept: 1 });
      expect(weighIns).toEqual({ ...NONE, added: 1 });
      expect((await stored()).days).toEqual([]);
      expect((await api.get(`/days/${dateOf(1)}`)).body).toEqual(before);
      expect(await eatenBefore(2)).toBe(1500);
    });

    it('counts in place of the total when it is logged after the import', async () => {
      await importDays({ day: 1, kg: 80, kcal: 3000, mark: 'No' });
      const entry = await eat(1, 1500);
      expect(await eatenBefore(2)).toBe(1500);

      const { days } = await importDays({ day: 1, kcal: 3100, mark: 'No' });
      expect(days).toEqual({ ...NONE, kept: 1 });
      expect(await eatenBefore(2)).toBe(1500);

      await api.delete(`/log-entries/${entry.id}`).expect(204);
      expect(await eatenBefore(2)).toBe(3000);
    });

    it('leaves out an imported day that is marked partly logged', async () => {
      await importDays(
        { day: 1, kg: 80, kcal: 1000, mark: 'No' },
        { day: 2, kcal: 2000, mark: 'No' },
      );

      await mark(1, true);
      expect(await eatenBefore(3)).toBe(2000);

      await mark(1, false);
      expect(await eatenBefore(3)).toBe(1500);
    });
  });

  it('takes a day of 0 kcal for one without food', async () => {
    await importDays(
      { day: 1, kg: 80, kcal: 2000, mark: 'No' },
      { day: 2, kcal: 1000, mark: 'No' },
    );

    // Not asked about, though it has no mark
    await importDays({ day: 2, kcal: 0 });

    expect(await eatenBefore(3)).toBe(2000);
  });

  it('leaves out what is over a limit, with the reason, and takes the rest', async () => {
    const answer = await importDays(
      { day: 1, kg: 19, kcal: 2000, mark: 'No' },
      { day: 2, kg: 80, kcal: 10_001, mark: 'No' },
    );

    expect(answer).toEqual({
      weighIns: {
        ...NONE,
        added: 1,
        leftOut: [
          { date: dateOf(1), reason: 'A weigh-in is between 20 and 400 kg' },
        ],
      },
      days: {
        ...NONE,
        added: 1,
        leftOut: [
          {
            date: dateOf(2),
            reason: 'The number of calories is not between 0 and 10,000',
          },
        ],
      },
    });
  });

  it('saves a history of ten years', async () => {
    const file = exportOf(
      ...Array.from({ length: 3650 }, (_, i) => ({
        day: i + 1,
        kg: 80,
        kcal: 2000,
        mark: 'No' as const,
      })),
    );

    expect(await imported(file)).toEqual({
      weighIns: { ...NONE, added: 3650 },
      days: { ...NONE, added: 3650 },
    });
  });

  it("does not look at or change another user's days", async () => {
    await importDays({ day: 1, kg: 80, kcal: 2000, mark: 'No' });
    await eat(2, 1500);
    const before = await stored();
    const other = await registerAndLogin(app);

    const answer = await imported(
      exportOf(
        { day: 1, kg: 90, kcal: 3000, mark: 'No' },
        { day: 2, kcal: 3000, mark: 'No' },
      ),
      undefined,
      other,
    );

    expect(answer).toEqual({
      weighIns: { ...NONE, added: 1 },
      days: { ...NONE, added: 2 },
    });
    expect(await stored()).toEqual(before);
    expect(await eatenBefore(3)).toBe(1750);
  });

  it('saves each day once when two imports arrive together', async () => {
    const file = exportOf({ day: 1, kg: 80, kcal: 2000, mark: 'No' });

    const answers = await Promise.all([1, 2, 3].map(() => send(file)));

    expect(answers.map(({ status }) => status)).toEqual([201, 201, 201]);
    const added = answers.map(({ body }) => (body as ImportBody).days.added);
    expect(added.sort()).toEqual([0, 0, 1]);
  });

  it('keeps a weigh-in that is typed while the import runs', async () => {
    // The import has read the history by then and waits to write this row
    const res = await answerAfter(
      app,
      `INSERT INTO "weigh_in" ("userId", "date", "weightKg")
       VALUES ($1, '${dateOf(1)}', 81)`,
      user.id,
      send(exportOf({ day: 1, kg: 80 }, { day: 2, kg: 80 })),
    );

    expect(res.status).toBe(201);
    expect((await weights()).map(({ weightKg }) => weightKg)).toEqual([81, 80]);
  });

  it('saves nothing when one day fails to save', async () => {
    const dataSource = app.get(DataSource);
    await dataSource.query(
      `ALTER TABLE "imported_day" ADD CONSTRAINT "no_1234"
       CHECK ("kcal" <> 1234) NOT VALID`,
    );
    try {
      await send(
        exportOf(
          { day: 1, kg: 80, kcal: 2000, mark: 'No' },
          { day: 2, kcal: 1234, mark: 'No' },
        ),
      ).expect(500);
    } finally {
      await dataSource.query(
        'ALTER TABLE "imported_day" DROP CONSTRAINT "no_1234"',
      );
    }
    expect(await stored()).toEqual({ weighIns: [], days: [] });
  });

  describe('a file it cannot use', () => {
    it('is refused in the short layout, with a message', async () => {
      const res = await send(
        buildExport({
          rows: [
            { Date: serialOf(1), 'Weight (kg)': 80, 'Calories (kcal)': 2000 },
          ],
        }),
        'FULLY_LOGGED',
      );

      expect(res.status).toBe(400);
      expect(messageOf(res)).toBe(
        'This is the quick export, with everything on one sheet. The import needs the full export, with a sheet for each series.',
      );
      expect(await stored()).toEqual({ weighIns: [], days: [] });
    });

    it('has its cells repeated to the user and not in a log', async () => {
      const written = [process.stdout, process.stderr].map((stream) =>
        jest.spyOn(stream, 'write').mockReturnValue(true),
      );
      const res = await send(exportOf({ day: 1, kg: 'secret cell' }));
      const logged = written.flatMap((write) => write.mock.calls).join();
      written.forEach((write) => write.mockRestore());

      expect(res.status).toBe(400);
      expect(messageOf(res)).toBe(
        'Sheet "Scale Weight", row 2, column "Weight (kg)": expected a number, found "secret cell".',
      );
      expect(logged).not.toContain('secret cell');
    });

    it('is refused when it is too big, packed or unpacked', async () => {
      const over = await send(Buffer.alloc(10 * 1024 * 1024 + 1));
      const farOff = await send(
        withRows(exportOf({ day: 1, kg: 80 }), 3, '<row r="3000000"/>'),
      );

      expect([over.status, farOff.status]).toEqual([413, 400]);
      expect(messageOf(farOff)).toBe(
        'A sheet in the file is too big: the most is 100,000 rows and 1,000,000 cells, with the empty ones between them.',
      );
    });

    it('is refused when there is none', async () => {
      const none = await api.post('/imports/history', {});

      expect(none.status).toBe(400);
      expect(messageOf(none)).toBe('File is required');
    });
  });

  it('needs a signed-in user', async () => {
    await request(app.getHttpServer()).post('/api/imports/history').expect(401);
  });
});
