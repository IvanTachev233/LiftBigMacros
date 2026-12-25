import { INestApplication } from '@nestjs/common';
import { createHash } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AuthSession } from '../src/auth/auth-session.entity';
import { TokenPair } from '../src/auth/auth.service';
import { User } from '../src/auth/user.entity';
import {
  createE2eApp,
  createExistingUser,
  E2eUser,
  login,
  mailedCode,
} from './e2e-app';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

// Refresh-token sessions through HTTP. Time moves with a Date.now offset:
// the session service and JWT signing/verification both read Date.now.
describe('Auth sessions (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let user: E2eUser;
  let offset = 0;
  // The real time, read without Date.now so the spy can't loop back to it
  const realNow = () => Math.floor(performance.timeOrigin + performance.now());
  const advance = (ms: number) => {
    offset += ms;
  };

  const server = () => app.getHttpServer();
  const refresh = (refresh_token: string) =>
    request(server()).post('/api/auth/refresh').send({ refresh_token });
  const logout = (refresh_token: string) =>
    request(server()).post('/api/auth/logout').send({ refresh_token });
  const getMe = (token: string) =>
    request(server())
      .get('/api/users/me')
      .set('Authorization', `Bearer ${token}`);
  const pairOf = (res: request.Response) => res.body as TokenPair;
  // The refresh token of a successful refresh
  const rotate = async (token: string) =>
    pairOf(await refresh(token).expect(200)).refresh_token;
  const sessionsOf = (userId: string) =>
    dataSource.getRepository(AuthSession).findBy({ userId });
  const claimsOf = (token: string) =>
    JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()) as {
      sub: string;
      email: string;
      ver: number;
      exp: number;
      iat: number;
    };

  beforeAll(async () => {
    app = await createE2eApp();
    dataSource = app.get(DataSource);
  });

  beforeEach(async () => {
    offset = 0;
    jest.spyOn(Date, 'now').mockImplementation(() => realNow() + offset);
    // Signed in once, so the user has exactly one session
    user = await login(app, await createExistingUser(app));
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('signing in', () => {
    it('returns an access token and a refresh token that work', async () => {
      await getMe(user.token).expect(200);
      const res = await refresh(user.refreshToken).expect(200);
      const pair = pairOf(res);
      expect(Object.keys(pair).sort()).toEqual([
        'access_token',
        'refresh_token',
      ]);
      expect(pair.refresh_token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    });

    it('signs access tokens for 15 minutes', async () => {
      const { iat, exp } = claimsOf(user.token);
      expect(exp - iat).toBe(15 * 60);
      advance(15 * MINUTE + 1000);
      await getMe(user.token).expect(401);
    });

    it('stores only the hash of the refresh token', async () => {
      const [session] = await sessionsOf(user.id);
      expect(session.tokenHash).toBe(
        createHash('sha256').update(user.refreshToken).digest('hex'),
      );
      const rows: unknown[] = await dataSource.query(
        'SELECT * FROM "auth_session" WHERE "userId" = $1',
        [user.id],
      );
      expect(rows).toHaveLength(1);
      expect(JSON.stringify(rows)).not.toContain(user.refreshToken);

      const next = await rotate(user.refreshToken);
      expect(JSON.stringify(await sessionsOf(user.id))).not.toContain(next);
    });

    it('deletes the user’s revoked and expired sessions', async () => {
      const revoked = await login(app, user);
      await logout(revoked.refreshToken).expect(204);
      await login(app, user);
      // The first session and the new one; the revoked one went
      expect(await sessionsOf(user.id)).toHaveLength(2);

      advance(31 * DAY);
      const fresh = await login(app, user);
      const sessions = await sessionsOf(user.id);
      expect(sessions).toHaveLength(1);
      expect(sessions[0].tokenHash).toBe(
        createHash('sha256').update(fresh.refreshToken).digest('hex'),
      );
    });
  });

  describe('refresh', () => {
    it('returns a new pair; the old token is reuse after 60 s', async () => {
      const res = await refresh(user.refreshToken).expect(200);
      const pair = pairOf(res);
      expect(pair.refresh_token).not.toBe(user.refreshToken);
      await getMe(pair.access_token).expect(200);

      advance(61_000);
      await refresh(user.refreshToken).expect(401);
    });

    it('rotates the previous token again within 60 s (lost response)', async () => {
      await rotate(user.refreshToken);
      advance(30_000);
      const retried = await rotate(user.refreshToken);
      await rotate(retried);
    });

    it('counts the 60 s from the first rotation, not from a retry', async () => {
      await rotate(user.refreshToken);
      advance(30_000);
      await rotate(user.refreshToken);
      advance(31_000);
      await refresh(user.refreshToken).expect(401);
    });

    it('answers two concurrent refreshes with one token', async () => {
      const results = await Promise.all([
        refresh(user.refreshToken),
        refresh(user.refreshToken),
      ]);
      expect(results.map((res) => res.status)).toEqual([200, 200]);

      // The session holds the token issued last; the other answer's is gone
      const [session] = await sessionsOf(user.id);
      expect(session.revokedAt).toBeNull();
      const latest = results
        .map((res) => pairOf(res).refresh_token)
        .filter(
          (token) =>
            createHash('sha256').update(token).digest('hex') ===
            session.tokenHash,
        );
      expect(latest).toHaveLength(1);
      await rotate(latest[0]);
      const [after] = await sessionsOf(user.id);
      expect(after.revokedAt).toBeNull();
    });

    it('revokes the session when the previous token comes back after 60 s', async () => {
      const current = await rotate(user.refreshToken);
      advance(61_000);
      await refresh(user.refreshToken).expect(401);
      await refresh(current).expect(401);
      const [session] = await sessionsOf(user.id);
      expect(session.revokedAt).toBeInstanceOf(Date);
    });

    it('rejects a token older than the previous one', async () => {
      const second = await rotate(user.refreshToken);
      advance(61_000);
      await rotate(second);
      await refresh(user.refreshToken).expect(401);
    });

    it('rejects an unknown token', async () => {
      await refresh(Buffer.alloc(32).toString('base64url')).expect(401);
    });

    it('ends a session unused for 30 days', async () => {
      advance(29 * DAY);
      const token = await rotate(user.refreshToken);
      advance(29 * DAY);
      const next = await rotate(token);
      advance(30 * DAY + 1000);
      await refresh(next).expect(401);
    });

    it('ends a session 90 days after sign-in however often it is used', async () => {
      let token = user.refreshToken;
      for (let i = 0; i < 3; i++) {
        advance(29 * DAY);
        token = await rotate(token);
      }
      advance(3 * DAY);
      await refresh(token).expect(401);
    });

    it('signs the new access token from the current user row', async () => {
      const email = `renamed-${user.email}`;
      await dataSource.getRepository(User).update(user.id, { email });

      const { access_token } = pairOf(
        await refresh(user.refreshToken).expect(200),
      );
      expect(claimsOf(access_token)).toMatchObject({ sub: user.id, email });
    });

    it('needs a refresh token in the body', async () => {
      await request(server()).post('/api/auth/refresh').send({}).expect(400);
    });
  });

  describe('ending other sessions', () => {
    it('a raised token version ends every session and access token', async () => {
      const other = await login(app, user);
      await dataSource
        .getRepository(User)
        .increment({ id: user.id }, 'tokenVersion', 1);

      await getMe(user.token).expect(401);
      await refresh(user.refreshToken).expect(401);
      await refresh(other.refreshToken).expect(401);
      const again = await login(app, user);
      await refresh(again.refreshToken).expect(200);
    });

    it('password reset ends every session and access token', async () => {
      const other = await login(app, user);
      await request(server())
        .post('/api/auth/forgot-password')
        .send({ email: user.email })
        .expect(204);
      await request(server())
        .post('/api/auth/reset-password')
        .send({
          email: user.email,
          code: mailedCode(app, user.email),
          newPassword: 'Brand-new-secret-1',
        })
        .expect(204);

      for (const session of [user, other]) {
        await getMe(session.token).expect(401);
        await refresh(session.refreshToken).expect(401);
      }
      const again = await login(app, {
        ...user,
        password: 'Brand-new-secret-1',
      });
      await getMe(again.token).expect(200);
      await refresh(again.refreshToken).expect(200);
    });

    it('deleting an account ends its sessions', async () => {
      await dataSource.getRepository(User).delete(user.id);
      await getMe(user.token).expect(401);
      await refresh(user.refreshToken).expect(401);
      expect(await sessionsOf(user.id)).toHaveLength(0);
    });
  });

  describe('logout', () => {
    it('answers 204 and ends the session', async () => {
      const res = await logout(user.refreshToken).expect(204);
      expect(res.text).toBe('');
      await refresh(user.refreshToken).expect(401);
      await logout(user.refreshToken).expect(204);
    });

    it('answers 204 for an unknown token', async () => {
      await logout(Buffer.alloc(32).toString('base64url')).expect(204);
    });

    it('leaves the user’s other sessions alone', async () => {
      const other = await login(app, user);
      await logout(user.refreshToken).expect(204);
      await refresh(other.refreshToken).expect(200);
    });

    it('needs a refresh token in the body', async () => {
      await request(server()).post('/api/auth/logout').send({}).expect(400);
    });
  });
});
