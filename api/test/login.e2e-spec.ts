import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { SignedIn } from '../src/auth/auth.service';
import {
  ageCodes,
  createE2eApp,
  createExistingUser,
  E2eUser,
  endLoginLock,
  mailedCode,
  sentMails,
} from './e2e-app';

// Logging in with an email and password through HTTP, verified or not.
describe('Login (e2e)', () => {
  let app: INestApplication<App>;

  const password = 'Secret-1';
  const server = () => app.getHttpServer();
  const login = (email: string, pass = password) =>
    request(server()).post('/api/auth/login').send({ email, password: pass });
  const mailsTo = (email: string) =>
    sentMails(app).sent.filter((mail) => mail.to === email).length;

  beforeAll(async () => {
    app = await createE2eApp();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('a verified account', () => {
    let user: Pick<E2eUser, 'id' | 'email' | 'password'>;

    beforeEach(async () => {
      user = await createExistingUser(app);
    });

    it('gets the tokens and the user, and no mail', async () => {
      const res = await login(user.email).expect(200);
      const body = res.body as SignedIn;
      expect(body).toEqual({
        access_token: expect.any(String) as string,
        refresh_token: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/) as string,
        user: { id: user.id, email: user.email },
      });
      const me = await request(server())
        .get('/api/users/me')
        .set('Authorization', `Bearer ${body.access_token}`)
        .expect(200);
      expect(me.body).toEqual({ id: user.id, email: user.email });
      expect(mailsTo(user.email)).toBe(0);
    });

    it('can type the email in any case', async () => {
      await login(` ${user.email.toUpperCase()} `).expect(200);
    });

    it('keeps a password from before the rule for new ones', async () => {
      const older = await createExistingUser(app, 'secret');
      await login(older.email, older.password).expect(200);
    });

    it('needs the exact password', async () => {
      await login(user.email, password.toUpperCase()).expect(401);
      await login(user.email, ` ${password}`).expect(401);
    });

    it('gets the same 401 for a wrong password as an unknown email', async () => {
      const wrong = await login(user.email, 'wrong-password').expect(401);
      const unknown = await login(
        `e2e-nobody-${randomUUID()}@example.com`,
      ).expect(401);
      expect((wrong.body as { message: string }).message).toBe(
        'Invalid credentials',
      );
      expect(unknown.body).toEqual(wrong.body);
    });
  });

  describe('an unverified account', () => {
    let email: string;

    beforeEach(async () => {
      email = `e2e-login-${randomUUID()}@example.com`;
      await request(server())
        .post('/api/auth/register')
        .send({ email, password })
        .expect(201);
    });

    it('gets 403 EMAIL_NOT_VERIFIED and a new code, which signs in', async () => {
      await ageCodes(app, email);
      const res = await login(email).expect(403);
      expect(res.body).toEqual({
        statusCode: 403,
        code: 'EMAIL_NOT_VERIFIED',
        message: 'Confirm your email to log in.',
        email,
      });
      expect(mailsTo(email)).toBe(2);
      await request(server())
        .post('/api/auth/verify-email')
        .send({ email, code: mailedCode(app, email) })
        .expect(200);
      await login(email).expect(200);
    });

    it('still gets 403 (not 429) inside the cooldown, without a new mail', async () => {
      const res = await login(email).expect(403);
      expect(res.body).toMatchObject({ code: 'EMAIL_NOT_VERIFIED' });
      expect(mailsTo(email)).toBe(1);
    });

    it('still gets 403 (not 503) when the mail cannot be sent', async () => {
      await ageCodes(app, email);
      jest
        .spyOn(sentMails(app), 'send')
        .mockRejectedValueOnce(new Error('provider down'));
      await login(email).expect(403);
    });

    it('gets 401 for a wrong password, and no mail', async () => {
      await ageCodes(app, email);
      const res = await login(email, 'wrong-password').expect(401);
      expect(res.body).not.toHaveProperty('code');
      expect(mailsTo(email)).toBe(1);
    });
  });

  describe('after too many wrong passwords', () => {
    let user: Pick<E2eUser, 'id' | 'email' | 'password'>;

    const wrongLogins = async (email: string, times: number) => {
      const answers: number[] = [];
      for (let i = 0; i < times; i++) {
        answers.push((await login(email, 'wrong-password')).status);
      }
      return answers;
    };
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

    beforeEach(async () => {
      user = await createExistingUser(app);
    });

    it('answers the 5th with 429, then every password, the right one too', async () => {
      expect(await wrongLogins(user.email, 4)).toEqual([401, 401, 401, 401]);
      expectLocked(await login(user.email, 'wrong-password'));
      expectLocked(await login(user.email));
      expectLocked(await login(user.email, 'wrong-password'));
      expectLocked(await login(user.email.toUpperCase()));
    });

    it('takes the right password when the lock has run out, with a fresh count', async () => {
      await wrongLogins(user.email, 5);
      expectLocked(await login(user.email));
      await endLoginLock(app, user.email);
      expect(await wrongLogins(user.email, 4)).toEqual([401, 401, 401, 401]);
      await login(user.email).expect(200);
      expect(await wrongLogins(user.email, 4)).toEqual([401, 401, 401, 401]);
      expectLocked(await login(user.email, 'wrong-password'));
    });

    it('locks one account only', async () => {
      const other = await createExistingUser(app);
      await wrongLogins(user.email, 5);
      expectLocked(await login(user.email));
      await login(other.email).expect(200);
    });

    it('counts parallel guesses one by one', async () => {
      const answers = await Promise.all(
        Array.from({ length: 12 }, () => login(user.email, 'wrong-password')),
      );
      const statuses = answers.map((res) => res.status).sort();
      expect(statuses).toEqual([
        ...Array<number>(4).fill(401),
        ...Array<number>(8).fill(429),
      ]);
      expectLocked(await login(user.email));
    });

    it('locks an unverified account too, without a mail', async () => {
      const email = `e2e-login-${randomUUID()}@example.com`;
      await request(server())
        .post('/api/auth/register')
        .send({ email, password })
        .expect(201);
      await ageCodes(app, email);
      // The right password clears the count and still answers 403
      await wrongLogins(email, 4);
      await login(email).expect(403);
      expect(mailsTo(email)).toBe(2);
      await ageCodes(app, email);
      expect(await wrongLogins(email, 4)).toEqual([401, 401, 401, 401]);
      expectLocked(await login(email, 'wrong-password'));
      expectLocked(await login(email));
      expect(mailsTo(email)).toBe(2);
    });

    it('never answers 429 for an unknown email', async () => {
      const email = `e2e-nobody-${randomUUID()}@example.com`;
      expect(await wrongLogins(email, 7)).toEqual(Array(7).fill(401));
    });
  });

  it('refuses a password that goes on after the 72 bytes bcrypt reads', async () => {
    const email = `e2e-login-${randomUUID()}@example.com`;
    const longest = password + 'a'.repeat(64);
    await request(server())
      .post('/api/auth/register')
      .send({ email, password: longest })
      .expect(201);
    await request(server())
      .post('/api/auth/verify-email')
      .send({ email, code: mailedCode(app, email) })
      .expect(200);

    const wrong = await login(email, 'wrong-password').expect(401);
    const tooLong = await login(email, `${longest}a`).expect(401);
    expect(tooLong.body).toEqual(wrong.body);
    await login(email, longest).expect(200);
  });

  it('rejects a body without an email or password', async () => {
    const send = (body: object) =>
      request(server()).post('/api/auth/login').send(body);
    await send({ email: 'lifter@example.com' }).expect(400);
    await send({ password }).expect(400);
  });
});
