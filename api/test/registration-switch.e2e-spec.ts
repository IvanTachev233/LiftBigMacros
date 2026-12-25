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
  login,
  mailedCode,
  sentMails,
} from './e2e-app';

// REGISTRATION_OPEN through HTTP: it closes registering and nothing else.
describe('Registration switch (e2e)', () => {
  let app: INestApplication<App>;

  const password = 'Secret-12';
  const post = (path: string, body: object) =>
    request(app.getHttpServer()).post(`/api/auth/${path}`).send(body);
  const registration = () =>
    request(app.getHttpServer()).get('/api/auth/registration');
  const getMe = (token: string) =>
    request(app.getHttpServer())
      .get('/api/users/me')
      .set('Authorization', `Bearer ${token}`);
  const users = () => app.get(DataSource).getRepository(User);
  const start = async (value: string) => {
    process.env.REGISTRATION_OPEN = value;
    app = await createE2eApp();
  };

  afterAll(() => {
    process.env.REGISTRATION_OPEN = '';
  });

  describe('closed', () => {
    const closed = {
      statusCode: 403,
      code: 'REGISTRATION_CLOSED',
      message: 'Registration is closed.',
    };
    // Registered before the switch was turned off, the address unconfirmed
    const createUnconfirmedUser = async () => {
      const user = await createExistingUser(app);
      await users().update(user.id, { emailVerifiedAt: null });
      return user;
    };

    beforeAll(() => start('false'));
    afterAll(() => app.close());

    it('says so to anyone', async () => {
      const res = await registration().expect(200);
      expect(res.body).toEqual({ open: false });
    });

    it('refuses to register, with no account and no mail', async () => {
      const accounts = await users().count();
      const mails = sentMails(app).sent.length;
      const email = `e2e-${randomUUID()}@example.com`;

      const res = await post('register', { email, password }).expect(403);

      expect(res.body).toEqual(closed);
      expect(await users().count()).toBe(accounts);
      expect(sentMails(app).sent).toHaveLength(mails);
    });

    it('answers the same for a taken, an unconfirmed and an invalid address', async () => {
      const taken = await createExistingUser(app);
      const unconfirmed = await createUnconfirmedUser();
      const mails = sentMails(app).sent.length;

      for (const body of [
        { email: taken.email, password },
        { email: unconfirmed.email, password },
        { email: 'not an address', password: 'x' },
        {},
      ]) {
        const res = await post('register', body).expect(403);
        expect(res.body).toEqual(closed);
      }
      expect(sentMails(app).sent).toHaveLength(mails);
    });

    it('still logs in, renews the session and logs out', async () => {
      const user = await login(app, await createExistingUser(app));
      await getMe(user.token).expect(200);

      const res = await post('refresh', {
        refresh_token: user.refreshToken,
      }).expect(200);
      const { access_token, refresh_token } = res.body as SignedIn;
      await getMe(access_token).expect(200);

      await post('logout', { refresh_token }).expect(204);
      await post('refresh', { refresh_token }).expect(401);
    });

    it('still resets a forgotten password', async () => {
      const { email } = await createExistingUser(app);
      const newPassword = 'Another-34';

      await post('forgot-password', { email }).expect(204);
      const code = mailedCode(app, email);
      await post('reset-password', { email, code, newPassword }).expect(204);

      await login(app, { email, password: newPassword });
    });

    it('still confirms an account registered before', async () => {
      const { email, password } = await createUnconfirmedUser();
      const refused = await post('login', { email, password }).expect(403);
      expect(refused.body).toMatchObject({ code: 'EMAIL_NOT_VERIFIED' });

      await ageCodes(app, email);
      await post('resend-verification', { email }).expect(204);
      const mails = sentMails(app).sent.filter((mail) => mail.to === email);
      expect(mails).toHaveLength(2);

      const code = mailedCode(app, email);
      const res = await post('verify-email', { email, code }).expect(200);
      await getMe((res.body as SignedIn).access_token).expect(200);
    });
  });

  // Empty is unset, which is open outside production
  describe.each(['true', ''])('open, set to "%s"', (value) => {
    beforeAll(() => start(value));
    afterAll(() => app.close());

    it('says so to anyone', async () => {
      const res = await registration().expect(200);
      expect(res.body).toEqual({ open: true });
    });

    it('registers an account and mails its code', async () => {
      const email = `e2e-${randomUUID()}@example.com`;

      const res = await post('register', { email, password }).expect(201);

      expect(res.body).toEqual({ verificationRequired: true, email });
      expect(await users().countBy({ email })).toBe(1);
      const code = mailedCode(app, email);
      await post('verify-email', { email, code }).expect(200);
      await login(app, { email, password });
    });

    it('checks the body as before', async () => {
      await post('register', { email: 'not an address', password }).expect(400);
    });
  });
});
