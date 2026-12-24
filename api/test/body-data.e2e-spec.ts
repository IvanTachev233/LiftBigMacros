import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { createE2eApp, E2eUser, registerAndLogin } from './e2e-app';

const PATH = '/api/users/me/body-data';

// Made up. The years stay within an age of 18 to 100 until 2066
const BODY = {
  sex: 'FEMALE',
  yearOfBirth: 1986,
  heightCm: 165.5,
  activityLevel: 'LIGHTLY_ACTIVE',
};
const ANOTHER = {
  sex: 'MALE',
  yearOfBirth: 1966,
  heightCm: 180,
  activityLevel: 'VERY_ACTIVE',
};

// Body data through HTTP and the real database. Every test has its own users.
describe('Body data (e2e)', () => {
  let app: INestApplication<App>;
  let user: E2eUser;

  const get = (as: E2eUser = user) =>
    request(app.getHttpServer())
      .get(PATH)
      .set('Authorization', `Bearer ${as.token}`);
  const save = (body: object, as: E2eUser = user) =>
    request(app.getHttpServer())
      .put(PATH)
      .set('Authorization', `Bearer ${as.token}`)
      .send(body);
  const saved = async (as?: E2eUser) =>
    (await get(as).expect(200)).body as unknown;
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

  it('is a 404 until it is saved', async () => {
    const res = await get().expect(404);
    expect(messageOf(res)).toBe('There is no body data yet');
  });

  it('answers what was saved, and nothing else', async () => {
    const res = await save(BODY).expect(200);

    expect(res.body).toEqual(BODY);
    expect(await saved()).toEqual(BODY);
  });

  it('replaces all of it with the second', async () => {
    await save(BODY).expect(200);
    const second = await save(ANOTHER).expect(200);

    expect(second.body).toEqual(ANOTHER);
    expect(await saved()).toEqual(ANOTHER);
  });

  it('leaves one row when several arrive at once', async () => {
    const heights = [170, 171, 172, 173, 174, 175];
    const answers = await Promise.all(
      heights.map((heightCm) => save({ ...BODY, heightCm })),
    );

    expect(answers.map((res) => res.status)).toEqual(heights.map(() => 200));
    const rows: { heightCm: string }[] = await app
      .get(DataSource)
      .query('SELECT "heightCm" FROM "body_data" WHERE "userId" = $1', [
        user.id,
      ]);
    expect(rows).toHaveLength(1);
    expect(heights).toContain(Number(rows[0].heightCm));
  });

  it('takes every sex and activity level, and the limits of height', async () => {
    for (const changes of [
      { sex: 'MALE' },
      { sex: 'FEMALE' },
      { activityLevel: 'MOSTLY_SITTING' },
      { activityLevel: 'LIGHTLY_ACTIVE' },
      { activityLevel: 'MODERATELY_ACTIVE' },
      { activityLevel: 'VERY_ACTIVE' },
      { activityLevel: 'EXTREMELY_ACTIVE' },
      { heightCm: 100 },
      { heightCm: 250 },
    ]) {
      await save({ ...BODY, ...changes }).expect(200);
      expect(await saved()).toEqual({ ...BODY, ...changes });
    }
  });

  describe('a value past its limit', () => {
    const HEIGHT = 'Height is between 100 and 250 cm';
    const DECIMALS = 'Height is a number of cm with at most one decimal place';

    it.each([
      [{ sex: 'OTHER' }, 'Sex is either male or female'],
      [{ sex: undefined }, 'Sex is either male or female'],
      [{ heightCm: 99.9 }, HEIGHT],
      [{ heightCm: 250.1 }, HEIGHT],
      [{ heightCm: 180.25 }, DECIMALS],
      [{ heightCm: 1e-7 }, DECIMALS],
      [{ heightCm: '180' }, DECIMALS],
      [{ heightCm: null }, DECIMALS],
      [
        { activityLevel: 'ASLEEP' },
        'Activity level is mostly sitting, lightly active, moderately active, very active or extremely active',
      ],
    ])(
      'is refused with its message, and changes nothing: %p',
      async (changes, message) => {
        await save(ANOTHER).expect(200);

        const res = await save({ ...BODY, ...changes }).expect(400);

        expect(messageOf(res)).toContain(message);
        expect(await saved()).toEqual(ANOTHER);
      },
    );

    it('is refused for a year of birth, by the age it gives this year', async () => {
      const thisYear = new Date().getUTCFullYear();
      const [oldest, youngest] = [thisYear - 100, thisYear - 18];
      await save({ ...BODY, yearOfBirth: oldest }).expect(200);
      await save({ ...BODY, yearOfBirth: youngest }).expect(200);

      for (const year of [oldest - 1, youngest + 1, 1986.5, '1986', null]) {
        const res = await save({ ...BODY, yearOfBirth: year }).expect(400);
        expect(messageOf(res)).toEqual([
          `Year of birth is a whole number from ${oldest} to ${youngest}, for an age of 18 to 100`,
        ]);
      }
      expect(await saved()).toEqual({ ...BODY, yearOfBirth: youngest });
    });

    it('saves nothing when it is the first', async () => {
      await save({ ...BODY, heightCm: 99.9 }).expect(400);
      await get().expect(404);
    });
  });

  describe('two users', () => {
    let other: E2eUser;

    beforeEach(async () => {
      other = await registerAndLogin(app);
      await save(ANOTHER, other).expect(200);
    });

    it('each see and change only their own', async () => {
      await get().expect(404);
      await save(BODY).expect(200);

      expect(await saved()).toEqual(BODY);
      expect(await saved(other)).toEqual(ANOTHER);
    });

    it("cannot reach the other's with an id in the body or the query", async () => {
      const ids = { userId: other.id, id: other.id, user: { id: other.id } };
      const res = await save({ ...BODY, ...ids }).expect(200);

      expect(res.body).toEqual(BODY);
      expect(await saved()).toEqual(BODY);
      expect(await saved(other)).toEqual(ANOTHER);
      const read = await get().query({ userId: other.id }).expect(200);
      expect(read.body).toEqual(BODY);
    });

    it('lose their data with their account, and only theirs', async () => {
      await save(BODY).expect(200);
      const dataSource = app.get(DataSource);
      await dataSource.query('DELETE FROM "user" WHERE "id" = $1', [user.id]);

      const rows: { userId: string }[] = await dataSource.query(
        'SELECT "userId" FROM "body_data"',
      );
      const owners = rows.map((row) => row.userId);
      expect(owners).not.toContain(user.id);
      expect(owners).toContain(other.id);
    });
  });

  it('needs a signed-in user', async () => {
    const server = app.getHttpServer();
    await request(server).get(PATH).expect(401);
    await request(server).put(PATH).send(BODY).expect(401);
  });
});
