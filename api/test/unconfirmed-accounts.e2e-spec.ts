import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { User } from '../src/auth/user.entity';
import { EmailCode } from '../src/email-codes/email-code.entity';
import { EmailCodeService } from '../src/email-codes/email-code.service';
import { InMemoryMailTransport } from '../src/mail/in-memory-mail.transport';
import { MailService } from '../src/mail/mail.service';
import {
  ageCodes,
  createE2eApp,
  createExistingUser,
  mailedCode,
  sentMails,
} from './e2e-app';
import { connectE2eDatabase, e2eDataSourceOptions } from './e2e-database';

const DAY_SECONDS = 24 * 60 * 60;

// An account whose address isn't confirmed within 24 hours, through HTTP.
describe('Unconfirmed accounts (e2e)', () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let email: string;

  const password = 'Secret-12';
  const newPassword = 'Another-34';
  const post = (path: string, body: object) =>
    request(app.getHttpServer()).post(`/api/auth/${path}`).send(body);
  const register = (address: string, pass = password) =>
    post('register', { email: address, password: pass });
  const login = (address: string, pass = password) =>
    post('login', { email: address, password: pass });
  const verify = (address: string, code: string) =>
    post('verify-email', { email: address, code });
  const newEmail = () => `e2e-unconfirmed-${randomUUID()}@example.com`;
  const account = (address: string) =>
    dataSource.getRepository(User).findOneBy({ email: address });
  const codesOf = (userId: string) =>
    dataSource.getRepository(EmailCode).countBy({ userId });
  const mailsTo = (address: string) =>
    sentMails(app).sent.filter((mail) => mail.to === address).length;
  // Moves the account's creation back, by default to 24 hours ago
  const ageAccount = (address: string, seconds = DAY_SECONDS) =>
    dataSource.query(
      `UPDATE "user" SET "createdAt" = "createdAt" - $2 * interval '1 second'
       WHERE "email" = $1`,
      [address, seconds],
    );
  // Registered 24 hours ago and never confirmed; its code is still valid
  const registerExpired = async (address: string) => {
    await register(address).expect(201);
    await ageAccount(address);
  };

  beforeAll(async () => {
    app = await createE2eApp();
    dataSource = app.get(DataSource);
  });

  beforeEach(() => {
    email = newEmail();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('registering the address again', () => {
    it('succeeds after 24 hours, with the new password and without the old codes', async () => {
      await registerExpired(email);
      const old = await account(email);
      expect(await codesOf(old!.id)).toBe(1);

      await register(email, newPassword).expect(201);
      expect((await account(email))!.id).not.toBe(old!.id);
      expect(await codesOf(old!.id)).toBe(0);
      expect(mailsTo(email)).toBe(2);

      await verify(email, mailedCode(app, email)).expect(200);
      await login(email, password).expect(401);
      await login(email, newPassword).expect(200);
    });

    it('is refused before that, and the account stays as it was', async () => {
      await register(email).expect(201);
      await ageAccount(email, DAY_SECONDS - 60);
      const before = await account(email);

      const taken = await register(email, newPassword).expect(409);
      expect(taken.body).toMatchObject({ message: 'Email already exists' });
      expect(await account(email)).toEqual(before);
      expect(mailsTo(email)).toBe(1);
      await verify(email, mailedCode(app, email)).expect(200);
      await login(email, password).expect(200);
    });

    it('is refused for a confirmed account of any age', async () => {
      const user = await createExistingUser(app);
      await ageAccount(user.email, 400 * DAY_SECONDS);
      await register(user.email).expect(409);
      expect((await account(user.email))!.id).toBe(user.id);
      await login(user.email, user.password).expect(200);
    });

    it('makes one account when two come at once', async () => {
      await registerExpired(email);
      const answers = await Promise.all([
        register(email, newPassword),
        register(email, newPassword),
      ]);
      expect(answers.map((res) => res.status).sort()).toEqual([201, 409]);
      expect(await dataSource.getRepository(User).countBy({ email })).toBe(1);
      expect(mailsTo(email)).toBe(2);
      await verify(email, mailedCode(app, email)).expect(200);
      await login(email, newPassword).expect(200);
    });
  });

  it('removes every expired account when anyone registers', async () => {
    const other = newEmail();
    const young = newEmail();
    // Aged together: the second registration would remove the first
    await register(email).expect(201);
    await register(other).expect(201);
    await ageAccount(email);
    await ageAccount(other);
    await register(young).expect(201);
    expect(await account(email)).toBeNull();
    expect(await account(other)).toBeNull();
    expect(await account(young)).not.toBeNull();
  });

  describe('after 24 hours the account answers like an unknown address', () => {
    const nobody = 'e2e-nobody@example.com';

    beforeEach(async () => {
      await registerExpired(email);
      // Past the 60 s between two codes, so only the account's age stops a mail
      await ageCodes(app, email);
    });

    afterEach(() => {
      expect(mailsTo(email)).toBe(1);
    });

    it('login, with the right password too', async () => {
      const unknown = await login(nobody).expect(401);
      for (const pass of [password, 'Wrong-pass-1']) {
        expect((await login(email, pass).expect(401)).body).toEqual(
          unknown.body,
        );
      }
    });

    it('login while it is locked', async () => {
      // Two days, so that no time zone puts the lock's end in the past
      await dataSource.query(
        `UPDATE "user" SET "passwordLockedUntil" = now() + interval '2 days'
         WHERE "email" = $1`,
        [email],
      );
      const unknown = await login(nobody).expect(401);
      expect((await login(email).expect(401)).body).toEqual(unknown.body);
    });

    it('verify-email, with a code that is still valid too', async () => {
      const unknown = await verify(nobody, '123456').expect(400);
      const res = await verify(email, mailedCode(app, email)).expect(400);
      expect(res.body).toEqual(unknown.body);
      expect((await account(email))!.emailVerifiedAt).toBeNull();
    });

    it.each(['resend-verification', 'forgot-password'])('%s', async (path) => {
      const unknown = await post(path, { email: nobody });
      const res = await post(path, { email });
      expect(res.status).toBe(unknown.status);
      expect(res.body).toEqual(unknown.body);
    });

    it('reset-password', async () => {
      const reset = (address: string) =>
        post('reset-password', {
          email: address,
          code: mailedCode(app, email),
          newPassword,
        });
      const unknown = await reset(nobody).expect(400);
      expect((await reset(email).expect(400)).body).toEqual(unknown.body);
    });
  });

  describe('a confirmation at the moment of the removal', () => {
    // Resolves when a DELETE on the accounts waits for another transaction
    const removalWaits = async () => {
      for (let i = 0; i < 100; i++) {
        const [{ waiting }]: { waiting: number }[] = await dataSource.query(
          `SELECT count(*)::int AS waiting FROM pg_stat_activity
           WHERE datname = current_database() AND wait_event_type = 'Lock'
             AND query LIKE 'DELETE FROM "user"%'`,
        );
        if (waiting > 0) return;
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      throw new Error('No removal waited for the confirmation');
    };

    it('is kept when it comes first', async () => {
      await registerExpired(email);
      const confirming = dataSource.createQueryRunner();
      await confirming.connect();
      try {
        await confirming.startTransaction();
        await confirming.manager.update(
          User,
          { email },
          { emailVerifiedAt: new Date() },
        );
        const registering = register(newEmail()).then((res) => res.status);
        await removalWaits();
        await confirming.commitTransaction();
        expect(await registering).toBe(201);
      } finally {
        if (confirming.isTransactionActive) {
          await confirming.rollbackTransaction();
        }
        await confirming.release();
      }
      expect(await account(email)).not.toBeNull();
      await login(email).expect(200);
    });

    it('answers like a wrong code when the account went first', async () => {
      await register(email).expect(201);
      const codes = app.get(EmailCodeService);
      const check = codes.verify.bind(codes);
      jest.spyOn(codes, 'verify').mockImplementationOnce(async (...args) => {
        await check(...args);
        await dataSource.getRepository(User).delete({ email });
      });
      const res = await verify(email, mailedCode(app, email)).expect(400);
      expect(res.body).toEqual({
        statusCode: 400,
        message: 'Wrong code',
        attemptsLeft: 4,
      });
    });
  });

  it('removes the expired accounts, and no other, when the API starts', async () => {
    const young = newEmail();
    const confirmed = await createExistingUser(app);
    await register(young).expect(201);
    await ageAccount(young, DAY_SECONDS - 60);
    await ageAccount(confirmed.email, 400 * DAY_SECONDS);
    await registerExpired(email);

    // A second API on the same database, keeping what is in it
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(DataSource)
      .useFactory({
        factory: () =>
          connectE2eDatabase({ ...e2eDataSourceOptions(), dropSchema: false }),
      })
      .overrideProvider(MailService)
      .useValue(new InMemoryMailTransport())
      .compile();
    expect(await account(email)).not.toBeNull();
    const second = moduleRef.createNestApplication();
    try {
      await second.init();
      expect(await account(email)).toBeNull();
      expect(await account(young)).not.toBeNull();
      expect(await account(confirmed.email)).not.toBeNull();
    } finally {
      await second.close();
    }
  });

  it('gives an account stored without a creation time its 24 hours from now', async () => {
    const { id } = await createExistingUser(app);
    const [{ age }]: { age: number }[] = await dataSource.query(
      `SELECT abs(extract(epoch FROM now() - "createdAt"))::float AS age
       FROM "user" WHERE "id" = $1`,
      [id],
    );
    expect(age).toBeLessThan(60);
  });
});
