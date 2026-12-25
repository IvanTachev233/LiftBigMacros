import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { SignedIn } from '../src/auth/auth.service';
import { User } from '../src/auth/user.entity';
import {
  ageCodes,
  createE2eApp,
  createExistingUser,
  mailedCode,
  sentMails,
  weakPasswords,
} from './e2e-app';

// Sign-up through HTTP: register, verify-email and resend-verification.
describe('Email verification (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;

  const password = 'Secret-1';
  const server = () => app.getHttpServer();
  const register = (email: string, pass = password) =>
    request(server())
      .post('/api/auth/register')
      .send({ email, password: pass });
  const verify = (email: string, code: string) =>
    request(server()).post('/api/auth/verify-email').send({ email, code });
  const resend = (email: string) =>
    request(server()).post('/api/auth/resend-verification').send({ email });
  const login = (email: string) =>
    request(server()).post('/api/auth/login').send({ email, password });
  const mailsTo = (email: string) =>
    sentMails(app).sent.filter((mail) => mail.to === email).length;
  const wrongFor = (code: string) => (code === '000000' ? '111111' : '000000');
  const accounts = (email: string) =>
    dataSource.getRepository(User).findBy({ email });
  const verifiedAt = async (email: string) =>
    (await dataSource.getRepository(User).findOneByOrFail({ email }))
      .emailVerifiedAt;

  let email: string;

  beforeAll(async () => {
    app = await createE2eApp();
    dataSource = app.get(DataSource);
  });

  beforeEach(() => {
    email = `e2e-verify-${randomUUID()}@example.com`;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('register', () => {
    it('creates the account unverified, mails a code and returns no token', async () => {
      const res = await register(email).expect(201);
      expect(res.body).toEqual({ verificationRequired: true, email });
      expect(mailsTo(email)).toBe(1);
      expect(mailedCode(app, email)).toMatch(/^\d{6}$/);
      expect(await verifiedAt(email)).toBeNull();
    });

    it('stores a hash and never the password', async () => {
      await register(email, 'A-password-to-look-for-1').expect(201);
      const rows: { passwordHash: string }[] = await dataSource.query(
        'SELECT * FROM "user" WHERE "email" = $1',
        [email],
      );
      expect(rows[0].passwordHash).toMatch(/^\$2[aby]\$10\$.{53}$/);
      expect(JSON.stringify(rows)).not.toContain('A-password-to-look-for-1');
      // Not loaded unless asked for
      expect((await accounts(email))[0].passwordHash).toBeUndefined();
    });

    it('rejects a taken email with 409, in any case, and keeps the first password', async () => {
      await register(email).expect(201);
      const taken = await register(email, 'Another-secret-1').expect(409);
      expect((taken.body as { message: string }).message).toBe(
        'Email already exists',
      );
      await register(` ${email.toUpperCase()} `).expect(409);
      expect(mailsTo(email)).toBe(1);
      expect(await accounts(email)).toHaveLength(1);
      // 403 rather than 401: the first password is still the right one
      await login(email).expect(403);
    });

    it('makes one account when two registrations come at once', async () => {
      const answers = await Promise.all([register(email), register(email)]);
      expect(answers.map((res) => res.status).sort()).toEqual([201, 409]);
      expect(await accounts(email)).toHaveLength(1);
      expect(mailsTo(email)).toBe(1);
    });

    it('leaves no account behind when the mail cannot be sent, so a retry works', async () => {
      jest
        .spyOn(sentMails(app), 'send')
        .mockRejectedValueOnce(new Error('provider down'));
      await register(email).expect(503);
      expect(await accounts(email)).toEqual([]);
      await register(email).expect(201);
      await verify(email, mailedCode(app, email)).expect(200);
    });

    it('takes a password of 72 bytes and refuses one of 73', async () => {
      await register(email, password + 'a'.repeat(65)).expect(400);
      await register(email, password + 'é'.repeat(33)).expect(400);
      expect(await accounts(email)).toEqual([]);
      expect(mailsTo(email)).toBe(0);
      await register(email, password + 'a'.repeat(64)).expect(201);
    });

    it('refuses a password that lacks a part and names it, then takes one that has all', async () => {
      for (const [weak, lacks] of weakPasswords('password')) {
        const res = await register(email, weak).expect(400);
        expect((res.body as { message: string[] }).message).toEqual([lacks]);
      }
      expect(await accounts(email)).toEqual([]);
      expect(mailsTo(email)).toBe(0);
      await register(email, 'Secret-1').expect(201);
    });

    it('rejects a body without an email or password', async () => {
      await request(server())
        .post('/api/auth/register')
        .send({ email })
        .expect(400);
      await request(server())
        .post('/api/auth/register')
        .send({ password })
        .expect(400);
    });
  });

  describe('verify-email', () => {
    beforeEach(async () => {
      await register(email).expect(201);
    });

    it('signs in with the right code and marks the account verified', async () => {
      const [{ id }] = await accounts(email);
      const res = await verify(email, mailedCode(app, email)).expect(200);
      const body = res.body as SignedIn;
      expect(body).toEqual({
        access_token: expect.any(String) as string,
        refresh_token: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/) as string,
        user: { id, email },
      });
      expect(await verifiedAt(email)).toBeInstanceOf(Date);

      const me = await request(server())
        .get('/api/users/me')
        .set('Authorization', `Bearer ${body.access_token}`)
        .expect(200);
      expect(me.body).toEqual({ id, email });
      await request(server())
        .post('/api/auth/refresh')
        .send({ refresh_token: body.refresh_token })
        .expect(200);
      await login(email).expect(200);
    });

    it('answers a wrong code with 400 and attemptsLeft, and the 5th with 409', async () => {
      const code = mailedCode(app, email);
      for (const attemptsLeft of [4, 3, 2, 1]) {
        const res = await verify(email, wrongFor(code)).expect(400);
        expect(res.body).toMatchObject({ message: 'Wrong code', attemptsLeft });
      }
      await verify(email, wrongFor(code)).expect(409);
      // The spent code no longer works, even when right
      await verify(email, code).expect(409);
      expect(await verifiedAt(email)).toBeNull();
    });

    it('answers an expired code with 409', async () => {
      await dataSource.query(
        `UPDATE "email_code" SET "expiresAt" = "expiresAt" - interval '16 minutes'
         WHERE "userId" = (SELECT "id" FROM "user" WHERE "email" = $1)`,
        [email],
      );
      await verify(email, mailedCode(app, email)).expect(409);
      expect(await verifiedAt(email)).toBeNull();
    });

    it('answers an unknown and a verified email like a first wrong code', async () => {
      const wrong = await verify(email, wrongFor(mailedCode(app, email)));
      expect(wrong.status).toBe(400);
      const existing = await createExistingUser(app);
      for (const other of [
        `e2e-nobody-${randomUUID()}@example.com`,
        existing.email,
      ]) {
        const res = await verify(other, '123456').expect(400);
        expect(res.body).toEqual(wrong.body);
        expect(res.body).toMatchObject({ attemptsLeft: 4 });
      }
    });

    it('rejects a body without an email or code', async () => {
      await request(server())
        .post('/api/auth/verify-email')
        .send({ email })
        .expect(400);
      await request(server())
        .post('/api/auth/verify-email')
        .send({ code: '123456' })
        .expect(400);
    });
  });

  describe('resend-verification', () => {
    it('answers 204 for an unknown email and sends nothing', async () => {
      const res = await resend(email).expect(204);
      expect(res.text).toBe('');
      expect(mailsTo(email)).toBe(0);
      expect(await accounts(email)).toEqual([]);
    });

    it('answers 204 for a verified account and sends nothing', async () => {
      const existing = await createExistingUser(app);
      await resend(existing.email).expect(204);
      expect(mailsTo(existing.email)).toBe(0);
    });

    it('answers 429 with retryAfterSeconds inside the cooldown, then mails a new code', async () => {
      await register(email).expect(201);
      const first = mailedCode(app, email);
      const limited = await resend(email).expect(429);
      expect(
        (limited.body as { retryAfterSeconds: number }).retryAfterSeconds,
      ).toBeGreaterThan(0);
      expect(mailsTo(email)).toBe(1);

      await ageCodes(app, email);
      await resend(email).expect(204);
      expect(mailsTo(email)).toBe(2);
      const second = mailedCode(app, email);
      if (second !== first) await verify(email, first).expect(400);
      await verify(email, second).expect(200);
    });

    it('answers 429 after 15 wrong entries across codes, as does verify-email', async () => {
      await register(email).expect(201);
      for (let round = 0; round < 3; round++) {
        if (round > 0) {
          await ageCodes(app, email);
          await resend(email).expect(204);
        }
        const wrong = wrongFor(mailedCode(app, email));
        for (const status of [400, 400, 400, 400, 409]) {
          await verify(email, wrong).expect(status);
        }
      }

      await ageCodes(app, email);
      for (const res of [
        await resend(email).expect(429),
        await verify(email, mailedCode(app, email)).expect(429),
      ]) {
        const { retryAfterSeconds } = res.body as { retryAfterSeconds: number };
        expect(res.body).toEqual({
          statusCode: 429,
          message: `Too many wrong codes. Try again in ${retryAfterSeconds} s.`,
          retryAfterSeconds,
        });
        expect(retryAfterSeconds).toBeGreaterThan(86_000);
      }
      // Logging in still answers 403, without a new code
      await login(email).expect(403);
      expect(mailsTo(email)).toBe(3);
      expect(await verifiedAt(email)).toBeNull();

      // A day later a new code works
      await ageCodes(app, email, 86_400);
      await resend(email).expect(204);
      await verify(email, mailedCode(app, email)).expect(200);
    });
  });

  it('has no sign-in by code any more', async () => {
    await request(server()).post('/api/auth/code').send({ email }).expect(404);
    await request(server())
      .post('/api/auth/sign-in')
      .send({ email, code: '123456' })
      .expect(404);
  });
});
