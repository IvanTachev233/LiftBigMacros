import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AuthSessionService } from '../src/auth/auth-session.service';
import { SignedIn } from '../src/auth/auth.service';
import { User } from '../src/auth/user.entity';
import { messageOf } from './api-call';
import {
  createE2eApp,
  createExistingUser,
  E2eUser,
  endLoginLock,
  login,
  weakPasswords,
} from './e2e-app';

// Changing the password while signed in, through HTTP.
describe('Change password (e2e)', () => {
  let app: INestApplication<App>;
  let user: E2eUser;

  const newPassword = 'Another-2';
  const server = () => app.getHttpServer();
  const change = (body: object, token = user.token) =>
    request(server())
      .post('/api/users/me/password')
      .set('Authorization', `Bearer ${token}`)
      .send(body);
  const changeWith = (currentPassword: string) =>
    change({ currentPassword, newPassword });
  const tryLogin = (password: string) =>
    request(server())
      .post('/api/auth/login')
      .send({ email: user.email, password });
  const getMe = (token: string) =>
    request(server())
      .get('/api/users/me')
      .set('Authorization', `Bearer ${token}`);
  const refresh = (refresh_token: string) =>
    request(server()).post('/api/auth/refresh').send({ refresh_token });
  // The stored columns a change writes
  const stored = () =>
    app
      .get(DataSource)
      .getRepository(User)
      .findOneOrFail({
        where: { id: user.id },
        select: {
          passwordHash: true,
          tokenVersion: true,
          failedPasswordAttempts: true,
          passwordLockedUntil: true,
        },
      });
  const expectLocked = (res: request.Response) => {
    expect(res.status).toBe(429);
    const { retryAfterSeconds } = res.body as { retryAfterSeconds: number };
    expect(res.body).toEqual({
      statusCode: 429,
      message: `Too many wrong passwords. Try again in ${retryAfterSeconds} s.`,
      retryAfterSeconds,
    });
    expect(retryAfterSeconds).toBeGreaterThan(870);
    expect(retryAfterSeconds).toBeLessThanOrEqual(900);
  };

  beforeAll(async () => {
    app = await createE2eApp();
  });

  beforeEach(async () => {
    user = await login(app, await createExistingUser(app));
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await app.close();
  });

  it('makes the new password the one that logs in', async () => {
    await changeWith(user.password).expect(200);
    await tryLogin(user.password).expect(401);
    await tryLogin(newPassword).expect(200);
  });

  it('goes on with this session on the returned tokens', async () => {
    const res = await changeWith(user.password).expect(200);
    const body = res.body as SignedIn;
    expect(body).toEqual({
      access_token: expect.any(String) as string,
      refresh_token: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/) as string,
      user: { id: user.id, email: user.email },
    });
    await getMe(body.access_token).expect(200);
    await refresh(body.refresh_token).expect(200);
  });

  it('ends every session from before, this one’s old tokens too', async () => {
    const other = await login(app, user);
    await changeWith(user.password).expect(200);
    for (const { token, refreshToken } of [other, user]) {
      await getMe(token).expect(401);
      await refresh(refreshToken).expect(401);
    }
  });

  it('refuses a wrong current password and changes nothing else', async () => {
    const other = await login(app, user);
    const before = await stored();
    const res = await changeWith('wrong-password').expect(403);
    expect(res.body).toEqual({
      statusCode: 403,
      code: 'WRONG_PASSWORD',
      message: 'Current password is incorrect',
      attemptsLeft: 4,
    });
    expect(await stored()).toEqual({ ...before, failedPasswordAttempts: 1 });
    await getMe(user.token).expect(200);
    await getMe(other.token).expect(200);
    await refresh(other.refreshToken).expect(200);
    await tryLogin(newPassword).expect(401);
    await tryLogin(user.password).expect(200);
  });

  it.each(weakPasswords('newPassword'))(
    'refuses %s as the new password: %s',
    async (weak, message) => {
      const res = await change({
        currentPassword: user.password,
        newPassword: weak,
      }).expect(400);
      expect(messageOf(res)).toEqual([message]);
      await tryLogin(user.password).expect(200);
    },
  );

  // bcrypt reads only the first 72 bytes
  it('refuses a new or current password over 72 bytes, even one that starts right', async () => {
    const long = `Aa-1${'x'.repeat(69)}`;
    const res = await change({
      currentPassword: user.password,
      newPassword: long,
    }).expect(400);
    expect(messageOf(res)).toEqual([
      'newPassword must be at most 72 bytes long',
    ]);

    const longest = long.slice(0, 72);
    user = await login(app, await createExistingUser(app, longest));
    await changeWith(long).expect(403);
    await changeWith(longest).expect(200);
  });

  it('keeps the old password and sessions when the new session cannot start', async () => {
    const before = await stored();
    jest
      .spyOn(app.get(AuthSessionService), 'start')
      .mockRejectedValueOnce(new Error('no session'));
    await changeWith(user.password).expect(500);
    expect(await stored()).toEqual(before);
    await getMe(user.token).expect(200);
    await refresh(user.refreshToken).expect(200);
  });

  it('does not count a try when the new password is refused', async () => {
    await change({
      currentPassword: 'wrong-password',
      newPassword: 'weak',
    }).expect(400);
    expect((await stored()).failedPasswordAttempts).toBe(0);
  });

  it('changes a password from before the rule for new ones', async () => {
    user = await login(app, await createExistingUser(app, 'secret'));
    await changeWith('secret').expect(200);
    await tryLogin(newPassword).expect(200);
  });

  it('needs both passwords and a valid token', async () => {
    await change({ newPassword }).expect(400);
    await change({ currentPassword: '', newPassword }).expect(400);
    await change({ currentPassword: user.password }).expect(400);

    const body = { currentPassword: user.password, newPassword };
    await request(server())
      .post('/api/users/me/password')
      .send(body)
      .expect(401);
    await change(body, 'not-a-token').expect(401);
    await tryLogin(user.password).expect(200);
  });

  describe('after too many wrong passwords', () => {
    const wrongChanges = async (times: number) => {
      const left: (number | undefined)[] = [];
      for (let i = 0; i < times; i++) {
        const res = await changeWith('wrong-password').expect(403);
        left.push((res.body as { attemptsLeft?: number }).attemptsLeft);
      }
      return left;
    };

    it('answers the 5th with 429 and locks the right one too, here and at login', async () => {
      expect(await wrongChanges(4)).toEqual([4, 3, 2, 1]);
      expectLocked(await changeWith('wrong-password'));
      expectLocked(await changeWith(user.password));
      expectLocked(await tryLogin(user.password));
      // Signed in all the same
      await getMe(user.token).expect(200);

      await endLoginLock(app, user.email);
      await changeWith(user.password).expect(200);
    });

    it('is locked by wrong passwords at login', async () => {
      for (let i = 0; i < 4; i++) {
        await tryLogin('wrong-password').expect(401);
      }
      expectLocked(await tryLogin('wrong-password'));
      expectLocked(await changeWith(user.password));
    });

    it('counts together with login, and a change clears the count', async () => {
      await tryLogin('wrong-password').expect(401);
      await tryLogin('wrong-password').expect(401);
      expect(await wrongChanges(2)).toEqual([2, 1]);
      const res = await changeWith(user.password).expect(200);
      user = { ...user, token: (res.body as SignedIn).access_token };
      expect(await stored()).toMatchObject({
        failedPasswordAttempts: 0,
        passwordLockedUntil: null,
      });
      expect(await wrongChanges(1)).toEqual([4]);
    });

    it('counts parallel guesses one by one', async () => {
      const answers = await Promise.all(
        Array.from({ length: 8 }, () => changeWith('wrong-password')),
      );
      expect(answers.map((res) => res.status).sort()).toEqual([
        ...Array<number>(4).fill(403),
        ...Array<number>(4).fill(429),
      ]);
    });
  });

  it('takes only one of two changes sent at once with the same password', async () => {
    const answers = await Promise.all([
      changeWith(user.password),
      change({ currentPassword: user.password, newPassword: 'Different-3' }),
    ]);
    // The second meets the new password, or already an ended token
    const statuses = answers.map((res) => res.status).sort();
    expect(statuses[0]).toBe(200);
    expect([401, 403]).toContain(statuses[1]);
    expect((await stored()).tokenVersion).toBe(1);
  });
});
