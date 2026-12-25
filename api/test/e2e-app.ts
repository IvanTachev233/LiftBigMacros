import { INestApplication } from '@nestjs/common';
import { AbstractLoader, ExpressLoader } from '@nestjs/serve-static';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { SignedIn } from '../src/auth/auth.service';
import { LOGIN_LOCK_MINUTES } from '../src/auth/password-limits';
import { User } from '../src/auth/user.entity';
import { InMemoryMailTransport } from '../src/mail/in-memory-mail.transport';
import { MailService } from '../src/mail/mail.service';
import { connectE2eDatabase } from './e2e-database';

// Boots the full AppModule on the e2e database, set up by the same function
// as main.ts. The schema is rebuilt from scratch every time. Mails are kept in
// memory; read them with sentMails(app).
export async function createE2eApp(): Promise<INestApplication<App>> {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(DataSource)
    .useFactory({ factory: () => connectE2eDatabase() })
    .overrideProvider(MailService)
    .useValue(new InMemoryMailTransport())
    // The module picks its loader before a testing module has an HTTP server,
    // and would take the one that serves nothing
    .overrideProvider(AbstractLoader)
    .useValue(new ExpressLoader())
    .compile();

  const app = moduleRef.createNestApplication<INestApplication<App>>();
  configureApp(app);
  // Listening on 127.0.0.1 ourselves: supertest would otherwise listen on
  // every interface and then call 127.0.0.1, where another local process
  // can hold the same port.
  await app.listen(0, '127.0.0.1');
  return app;
}

// Every mail the app sent, oldest first
export function sentMails(app: INestApplication<App>): InMemoryMailTransport {
  return app.get(MailService);
}

// The 6-digit code in the newest mail sent to this address
export function mailedCode(app: INestApplication<App>, email: string): string {
  const mail = sentMails(app).lastTo(email);
  const match = mail && /\b(\d{6})\b/.exec(mail.text);
  if (!match) throw new Error(`No code mailed to ${email}`);
  return match[1];
}

export interface E2eUser {
  id: string;
  email: string;
  password: string;
  token: string;
  refreshToken: string;
}

// Logs in a verified account and returns the tokens of the new session.
export async function login(
  app: INestApplication<App>,
  { email, password }: Pick<E2eUser, 'email' | 'password'>,
): Promise<E2eUser> {
  const res = await request(app.getHttpServer())
    .post('/api/auth/login')
    .send({ email, password })
    .expect(200);
  const {
    access_token: token,
    refresh_token: refreshToken,
    user,
  } = res.body as SignedIn;
  return { id: user.id, email, password, token, refreshToken };
}

// Registers a user with a unique email, confirms it with the mailed code,
// logs in and returns the login tokens.
export async function registerAndLogin(
  app: INestApplication<App>,
): Promise<E2eUser> {
  const email = `e2e-${randomUUID()}@example.com`;
  const password = 'Secret-1';
  await request(app.getHttpServer())
    .post('/api/auth/register')
    .send({ email, password })
    .expect(201);
  await request(app.getHttpServer())
    .post('/api/auth/verify-email')
    .send({ email, code: mailedCode(app, email) })
    .expect(200);
  return login(app, { email, password });
}

// A verified account stored directly, so no code was mailed; not logged in.
export async function createExistingUser(
  app: INestApplication<App>,
  password = 'Secret-1',
): Promise<Pick<E2eUser, 'id' | 'email' | 'password'>> {
  const id = randomUUID();
  const email = `e2e-${id}@example.com`;
  await app
    .get(DataSource)
    .getRepository(User)
    .insert({
      id,
      email,
      passwordHash: await bcrypt.hash(password, 4),
      emailVerifiedAt: new Date('2026-01-01T00:00:00Z'),
    });
  return { id, email, password };
}

// Passwords that each lack one part, with the message that names it
export const weakPasswords = (field: string): [string, string][] => [
  ['Secre-1', `${field} must have at least 8 characters`],
  ['secret-1', `${field} must contain an uppercase letter`],
  ['SECRET-1', `${field} must contain a lowercase letter`],
  ['Secret--', `${field} must contain a digit`],
  [
    'Secret12',
    `${field} must contain a character that is not a letter or a digit`,
  ],
];

// Moves the user's codes back, by default past the 60 s between two requests
export async function ageCodes(
  app: INestApplication<App>,
  email: string,
  seconds = 61,
): Promise<void> {
  await app.get(DataSource).query(
    `UPDATE "email_code"
     SET "createdAt" = "createdAt" - $2 * interval '1 second'
     WHERE "userId" = (SELECT "id" FROM "user" WHERE "email" = $1)`,
    [email, seconds],
  );
}

// Moves the end of the user's login lock back by its whole length
export async function endLoginLock(
  app: INestApplication<App>,
  email: string,
): Promise<void> {
  await app.get(DataSource).query(
    `UPDATE "user"
     SET "passwordLockedUntil" = "passwordLockedUntil" - $2 * interval '1 minute'
     WHERE "email" = $1`,
    [email, LOGIN_LOCK_MINUTES],
  );
}
