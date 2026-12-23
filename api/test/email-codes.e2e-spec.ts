import { HttpException, INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { User } from '../src/auth/user.entity';
import {
  EmailCode,
  EmailCodePurpose,
} from '../src/email-codes/email-code.entity';
import { EmailCodeService } from '../src/email-codes/email-code.service';
import {
  ageCodes,
  createE2eApp,
  createExistingUser,
  mailedCode,
  sentMails,
} from './e2e-app';

// The service on the real schema: locks, enum, limits and the cascade.
describe('Email codes (e2e)', () => {
  let app: INestApplication<App>;
  let codes: EmailCodeService;
  let user: Pick<User, 'id' | 'email'>;

  const statusOf = (promise: Promise<unknown>) =>
    promise.then(
      () => 200,
      (error: HttpException) => error.getStatus(),
    );

  beforeAll(async () => {
    app = await createE2eApp();
    codes = app.get(EmailCodeService);
  });

  beforeEach(async () => {
    user = await createExistingUser(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it('mails a code that verifies once and stores only its hash', async () => {
    await codes.issue(user, EmailCodePurpose.VERIFY_EMAIL);
    const code = mailedCode(app, user.email);

    const rows = await app
      .get(DataSource)
      .getRepository(EmailCode)
      .findBy({ userId: user.id });
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(code);

    await codes.verify(user.id, EmailCodePurpose.VERIFY_EMAIL, code);
    expect(
      await statusOf(
        codes.verify(user.id, EmailCodePurpose.VERIFY_EMAIL, code),
      ),
    ).toBe(409);
  });

  it('holds the cooldown in the database', async () => {
    await codes.issue(user, EmailCodePurpose.VERIFY_EMAIL);
    expect(
      await statusOf(codes.issue(user, EmailCodePurpose.VERIFY_EMAIL)),
    ).toBe(429);
  });

  it('keeps the two purposes apart', async () => {
    await codes.issue(user, EmailCodePurpose.VERIFY_EMAIL);
    const code = mailedCode(app, user.email);
    expect(
      await statusOf(codes.issue(user, EmailCodePurpose.RESET_PASSWORD)),
    ).toBe(200);
    const resetCode = mailedCode(app, user.email);
    if (resetCode !== code) {
      expect(
        await statusOf(
          codes.verify(user.id, EmailCodePurpose.RESET_PASSWORD, code),
        ),
      ).toBe(400);
    }
    await codes.verify(user.id, EmailCodePurpose.VERIFY_EMAIL, code);
    await codes.verify(user.id, EmailCodePurpose.RESET_PASSWORD, resetCode);
  });

  it('answers concurrent requests with one code and one 429', async () => {
    const results = await Promise.all([
      statusOf(codes.issue(user, EmailCodePurpose.VERIFY_EMAIL)),
      statusOf(codes.issue(user, EmailCodePurpose.VERIFY_EMAIL)),
    ]);
    expect(results.sort()).toEqual([200, 429]);
  });

  it('counts wrong entries', async () => {
    await codes.issue(user, EmailCodePurpose.VERIFY_EMAIL);
    const code = mailedCode(app, user.email);
    const wrong = code === '000000' ? '111111' : '000000';
    await expect(
      codes.verify(user.id, EmailCodePurpose.VERIFY_EMAIL, wrong),
    ).rejects.toMatchObject({ response: { attemptsLeft: 4 } });
  });

  it('leaves entries to the previous code while a new one is being mailed', async () => {
    const { VERIFY_EMAIL } = EmailCodePurpose;
    const enter = (code: string) =>
      statusOf(codes.verify(user.id, VERIFY_EMAIL, code));
    await codes.issue(user, VERIFY_EMAIL);
    const previous = mailedCode(app, user.email);
    const wrong = previous === '000000' ? '111111' : '000000';
    await ageCodes(app, user.email);

    const during: number[] = [];
    let next = '';
    let unsent = 400;
    const send = jest
      .spyOn(sentMails(app), 'send')
      .mockImplementationOnce(async (mail) => {
        next = /\b(\d{6})\b/.exec(mail.text)![1];
        if (next !== previous) unsent = await enter(next);
        during.push(await enter(wrong), await enter(previous));
      });
    await codes.issue(user, VERIFY_EMAIL);
    send.mockRestore();
    // The new code itself was a wrong entry on the previous one
    expect(unsent).toBe(400);
    expect(during).toEqual([400, 200]);
    expect(await enter(next)).toBe(200);
  });

  describe('limit on wrong entries across codes', () => {
    const { VERIFY_EMAIL, RESET_PASSWORD } = EmailCodePurpose;

    // Mails a code, enters this many wrong ones and moves on 61 seconds
    const spend = async (wrongEntries: number) => {
      await codes.issue(user, VERIFY_EMAIL);
      const code = mailedCode(app, user.email);
      for (let i = 0; i < wrongEntries; i++) await enter(wrongFor(code));
      await ageCodes(app, user.email);
    };
    const enter = (code: string) =>
      statusOf(codes.verify(user.id, VERIFY_EMAIL, code));
    const wrongFor = (code: string) =>
      code === '000000' ? '111111' : '000000';
    const wrongEntries = async () =>
      (
        await app
          .get(DataSource)
          .getRepository(EmailCode)
          .findBy({ userId: user.id, purpose: VERIFY_EMAIL })
      ).reduce((sum, row) => sum + row.attempts, 0);

    it('stops at 15 for one purpose and one account', async () => {
      for (let i = 0; i < 3; i++) await spend(5);
      expect(await enter(mailedCode(app, user.email))).toBe(429);
      const mails = sentMails(app).sent.length;
      expect(await statusOf(codes.issue(user, VERIFY_EMAIL))).toBe(429);
      expect(sentMails(app).sent).toHaveLength(mails);

      await codes.issue(user, RESET_PASSWORD);
      await codes.verify(user.id, RESET_PASSWORD, mailedCode(app, user.email));
      const other = await createExistingUser(app);
      await codes.issue(other, VERIFY_EMAIL);
      await codes.verify(other.id, VERIFY_EMAIL, mailedCode(app, other.email));
    });

    it('takes a new code when the oldest counted one is 24 hours old', async () => {
      for (let i = 0; i < 3; i++) await spend(5);
      // The codes are 183, 122 and 61 seconds old: only the first one leaves
      await ageCodes(app, user.email, 86_400 - 150);
      await codes.issue(user, VERIFY_EMAIL);
      const code = mailedCode(app, user.email);
      expect(await wrongEntries()).toBe(10);
      expect(await enter(wrongFor(code))).toBe(400);
      expect(await enter(code)).toBe(200);
    });

    it('counts parallel entries one by one', async () => {
      await spend(4);
      await spend(5);
      await spend(5);
      await codes.issue(user, VERIFY_EMAIL);
      const code = mailedCode(app, user.email);
      const answers = await Promise.all(
        Array.from({ length: 8 }, () => enter(wrongFor(code))),
      );
      expect(answers.sort()).toEqual([409, ...Array<number>(7).fill(429)]);
      expect(await wrongEntries()).toBe(15);
      expect(await enter(code)).toBe(429);
    });
  });

  it('goes with the user', async () => {
    await codes.issue(user, EmailCodePurpose.VERIFY_EMAIL);
    const dataSource = app.get(DataSource);
    await dataSource.query(`DELETE FROM "user" WHERE "id" = $1`, [user.id]);
    expect(
      await dataSource.getRepository(EmailCode).countBy({ userId: user.id }),
    ).toBe(0);
  });
});
