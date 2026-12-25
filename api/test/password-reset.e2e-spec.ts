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
  E2eUser,
  mailedCode,
  registerAndLogin,
  sentMails,
  weakPasswords,
} from './e2e-app';

// Forgot password through HTTP: forgot-password mails a RESET_PASSWORD code
// to verified accounts only, reset-password sets the new password.
describe('Password reset (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let user: E2eUser;

  const newPassword = 'Brand-new-secret-1';
  const server = () => app.getHttpServer();
  const forgot = (email: string) =>
    request(server()).post('/api/auth/forgot-password').send({ email });
  const reset = (email: string, code: string, password = newPassword) =>
    request(server())
      .post('/api/auth/reset-password')
      .send({ email, code, newPassword: password });
  const login = (email: string, password: string) =>
    request(server()).post('/api/auth/login').send({ email, password });
  const getMe = (token: string) =>
    request(server())
      .get('/api/users/me')
      .set('Authorization', `Bearer ${token}`);
  const refresh = (refresh_token: string) =>
    request(server()).post('/api/auth/refresh').send({ refresh_token });
  const mailsTo = (email: string) =>
    sentMails(app).sent.filter((mail) => mail.to === email);
  const wrongFor = (code: string) => (code === '000000' ? '111111' : '000000');
  const tokenVersion = async (id: string) =>
    (
      await dataSource
        .getRepository(User)
        .createQueryBuilder('user')
        .addSelect('user.tokenVersion')
        .where('user.id = :id', { id })
        .getOneOrFail()
    ).tokenVersion;
  // A reset code for the user: forgot-password, then the mailed code
  const requestCode = async (email = user.email) => {
    await forgot(email).expect(204);
    return mailedCode(app, email);
  };

  beforeAll(async () => {
    app = await createE2eApp();
    dataSource = app.get(DataSource);
  });

  beforeEach(async () => {
    user = await registerAndLogin(app);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('forgot-password', () => {
    it('answers 204 for an unknown email and sends nothing', async () => {
      const email = `e2e-nobody-${randomUUID()}@example.com`;
      const res = await forgot(email).expect(204);
      expect(res.text).toBe('');
      expect(mailsTo(email)).toHaveLength(0);
    });

    it('answers 204 for an unverified account and sends no reset code', async () => {
      const email = `e2e-unverified-${randomUUID()}@example.com`;
      await request(server())
        .post('/api/auth/register')
        .send({ email, password: 'Secret-1' })
        .expect(201);
      await ageCodes(app, email);
      await forgot(email).expect(204);
      const mails = mailsTo(email);
      expect(mails).toHaveLength(1);
      expect(mails[0].subject).toBe('Your LiftBig Macros verification code');
    });

    it('mails a 6-digit reset code to a verified account', async () => {
      const res = await forgot(user.email).expect(204);
      expect(res.text).toBe('');
      const mail = sentMails(app).lastTo(user.email)!;
      expect(mail.subject).toBe('Your LiftBig Macros password reset code');
      expect(mailedCode(app, user.email)).toMatch(/^\d{6}$/);
    });

    it('keeps answering 204 inside the cooldown without a second mail, then mails a new code', async () => {
      const first = await requestCode();
      const before = mailsTo(user.email).length;
      await forgot(user.email).expect(204);
      expect(mailsTo(user.email)).toHaveLength(before);

      await ageCodes(app, user.email);
      await forgot(user.email).expect(204);
      expect(mailsTo(user.email)).toHaveLength(before + 1);
      const second = mailedCode(app, user.email);
      // Only the newest code counts
      if (second !== first) await reset(user.email, first).expect(400);
      await reset(user.email, second).expect(204);
    });

    it('answers 204 when the mail cannot be sent', async () => {
      jest
        .spyOn(sentMails(app), 'send')
        .mockRejectedValueOnce(new Error('provider down'));
      await forgot(user.email).expect(204);
    });

    it('rejects a body without a valid email', async () => {
      await request(server())
        .post('/api/auth/forgot-password')
        .send({})
        .expect(400);
      await forgot('not-an-email').expect(400);
    });
  });

  describe('reset-password', () => {
    it('sets the new password and signs out every earlier token and session', async () => {
      const other = (await login(user.email, user.password).expect(200))
        .body as SignedIn;
      const code = await requestCode();
      await getMe(user.token).expect(200);
      const before = await tokenVersion(user.id);

      const res = await reset(user.email, code).expect(204);
      expect(res.text).toBe('');

      await login(user.email, user.password).expect(401);
      await getMe(user.token).expect(401);
      await getMe(other.access_token).expect(401);
      await refresh(user.refreshToken).expect(401);
      await refresh(other.refresh_token).expect(401);

      const fresh = (await login(user.email, newPassword).expect(200))
        .body as SignedIn;
      await getMe(fresh.access_token).expect(200);
      expect(await tokenVersion(user.id)).toBe(before + 1);
    });

    it('marks the email verified', async () => {
      const code = await requestCode();
      // An account whose verification was cleared after the code went out
      await dataSource
        .getRepository(User)
        .update(user.id, { emailVerifiedAt: null });

      await reset(user.email, code).expect(204);
      const after = await dataSource
        .getRepository(User)
        .findOneByOrFail({ id: user.id });
      expect(after.emailVerifiedAt).toBeInstanceOf(Date);
      await login(user.email, newPassword).expect(200);
    });

    it('answers a wrong code with 400 and attemptsLeft, and the 5th with 409', async () => {
      const code = await requestCode();
      for (const attemptsLeft of [4, 3, 2, 1]) {
        const res = await reset(user.email, wrongFor(code)).expect(400);
        expect(res.body).toMatchObject({ message: 'Wrong code', attemptsLeft });
      }
      await reset(user.email, wrongFor(code)).expect(409);
      // The spent code no longer works, even when right
      await reset(user.email, code).expect(409);
      await login(user.email, user.password).expect(200);
      await login(user.email, newPassword).expect(401);
      await getMe(user.token).expect(200);
    });

    it('lifts a login lock and clears the count', async () => {
      for (const status of [401, 401, 401, 401, 429]) {
        await login(user.email, 'wrong-password').expect(status);
      }
      await login(user.email, user.password).expect(429);
      await reset(user.email, await requestCode()).expect(204);
      for (const status of [401, 401, 401, 401]) {
        await login(user.email, 'wrong-password').expect(status);
      }
      await login(user.email, newPassword).expect(200);
    });

    it('answers 429 after 15 wrong entries across codes, to the right code too', async () => {
      let code = '';
      // The 15th entry ends its code, like the 5th on one code
      for (const [index, answers] of [
        [400, 400, 400, 400],
        [400, 400, 400, 400, 409],
        [400, 400, 400, 400, 409],
        [409],
      ].entries()) {
        if (index > 0) await ageCodes(app, user.email);
        code = await requestCode();
        for (const status of answers) {
          await reset(user.email, wrongFor(code)).expect(status);
        }
      }

      // The last code has not expired, but is no longer looked at
      for (const entry of [wrongFor(code), code]) {
        const res = await reset(user.email, entry).expect(429);
        const { retryAfterSeconds } = res.body as { retryAfterSeconds: number };
        expect(res.body).toEqual({
          statusCode: 429,
          message: `Too many wrong codes. Try again in ${retryAfterSeconds} s.`,
          retryAfterSeconds,
        });
        // The first code was moved back by three times 61 seconds
        expect(retryAfterSeconds).toBeLessThanOrEqual(86_400 - 183);
        expect(retryAfterSeconds).toBeGreaterThan(86_400 - 183 - 60);
      }

      // forgot-password doesn't tell, and mails nothing
      await ageCodes(app, user.email);
      const before = mailsTo(user.email).length;
      await forgot(user.email).expect(204);
      expect(mailsTo(user.email)).toHaveLength(before);
      await login(user.email, user.password).expect(200);
      await getMe(user.token).expect(200);

      // A day later a new code works
      await ageCodes(app, user.email, 86_400);
      const newCode = await requestCode();
      expect(mailsTo(user.email)).toHaveLength(before + 1);
      // The fourth code hasn't expired, so it must not be the one that works
      if (newCode !== code) await reset(user.email, code).expect(400);
      await reset(user.email, newCode).expect(204);
      await login(user.email, newPassword).expect(200);
    });

    it('takes no code whose mail failed, and keeps the previous one valid', async () => {
      const unsent: string[] = [];
      const failSend = () =>
        jest.spyOn(sentMails(app), 'send').mockImplementationOnce((mail) => {
          unsent.push(/\b(\d{6})\b/.exec(mail.text)![1]);
          return Promise.reject(new Error('provider down'));
        });
      for (let i = 0; i < 3; i++) {
        failSend();
        await forgot(user.email).expect(204);
        await reset(user.email, unsent[i]).expect(409);
      }
      await login(user.email, user.password).expect(200);

      const code = await requestCode();
      await ageCodes(app, user.email);
      failSend();
      await forgot(user.email).expect(204);
      expect(unsent).toHaveLength(4);
      if (unsent[3] !== code) await reset(user.email, unsent[3]).expect(400);
      await reset(user.email, code).expect(204);
      await login(user.email, newPassword).expect(200);
    });

    it('answers a used code with 409', async () => {
      const code = await requestCode();
      await reset(user.email, code).expect(204);
      await reset(user.email, code, 'Another-secret-1').expect(409);
      await login(user.email, newPassword).expect(200);
    });

    it('does not take a verification code', async () => {
      const email = `e2e-purpose-${randomUUID()}@example.com`;
      await request(server())
        .post('/api/auth/register')
        .send({ email, password: 'Secret-1' })
        .expect(201);
      await reset(email, mailedCode(app, email)).expect(409);
      await login(email, newPassword).expect(401);
    });

    it('answers an unknown email like a wrong code', async () => {
      const res = await reset(
        `e2e-nobody-${randomUUID()}@example.com`,
        '123456',
      ).expect(400);
      expect(res.body).toMatchObject({
        message: 'Wrong code',
        attemptsLeft: 4,
      });
    });

    it('rejects a new password that lacks a part or is over 72 bytes, naming why, before checking the code', async () => {
      const code = await requestCode();
      for (const [bad, reason] of [
        ...weakPasswords('newPassword'),
        [
          newPassword + 'a'.repeat(55),
          'newPassword must be at most 72 bytes long',
        ],
      ]) {
        const res = await reset(user.email, wrongFor(code), bad).expect(400);
        expect((res.body as { message: string[] }).message).toEqual([reason]);
        expect(res.body).not.toHaveProperty('attemptsLeft');
      }
      // Those requests did not count as wrong codes
      const wrong = await reset(user.email, wrongFor(code)).expect(400);
      expect(wrong.body).toMatchObject({ attemptsLeft: 4 });
      await reset(user.email, code).expect(204);
    });

    it('rejects a body without a code or new password', async () => {
      await request(server())
        .post('/api/auth/reset-password')
        .send({ email: user.email, newPassword })
        .expect(400);
      await request(server())
        .post('/api/auth/reset-password')
        .send({ email: user.email, code: '123456' })
        .expect(400);
    });
  });
});
