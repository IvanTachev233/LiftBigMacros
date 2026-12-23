import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { DataSource, FindOperator } from 'typeorm';
import { User } from '../auth/user.entity';
import { InMemoryMailTransport } from '../mail/in-memory-mail.transport';
import { createMailTransport } from '../mail/mail-transport.factory';
import { MailMessage, MailService } from '../mail/mail.service';
import { EmailCode, EmailCodePurpose } from './email-code.entity';
import { EmailCodeService } from './email-code.service';

type Row = Record<string, unknown>;

const USER = { id: randomUUID(), email: 'lifter@example.com' };
const OTHER_USER = { id: randomUUID(), email: 'other@example.com' };
const MINUTE = 60_000;

// In-memory email_code table behind the EntityManager calls the service
// makes. A transaction restores the table when its callback throws.
function fakeDataSource() {
  let rows: Row[] = [];
  const locks: { entity: string; mode?: string }[] = [];

  const matches = (row: Row, where: Row) =>
    Object.entries(where).every(([key, expected]) => {
      if (expected instanceof FindOperator) {
        if (expected.type === 'not' && expected.child?.type === 'isNull') {
          return row[key] !== null;
        }
        const value = (row[key] as Date).getTime();
        const bound = (expected.value as Date).getTime();
        if (expected.type === 'moreThan') return value > bound;
        if (expected.type === 'lessThanOrEqual') return value <= bound;
        throw new Error(`Unsupported operator ${expected.type}`);
      }
      return row[key] === expected;
    });

  const newestFirst = (a: Row, b: Row) =>
    (b.createdAt as Date).getTime() - (a.createdAt as Date).getTime();

  const check = (target: unknown) => {
    if (target !== EmailCode) throw new Error('Only email_code is faked');
  };

  const manager = {
    findOne: (
      target: unknown,
      options: { where: Row; lock?: { mode: string } },
    ) => {
      locks.push({
        entity: (target as { name: string }).name,
        mode: options.lock?.mode,
      });
      if (target === User) {
        const user = [USER, OTHER_USER].find((u) => u.id === options.where.id);
        return Promise.resolve(user ? { id: user.id } : null);
      }
      check(target);
      const found = rows
        .filter((r) => matches(r, options.where))
        .sort(newestFirst);
      return Promise.resolve(found[0] ? { ...found[0] } : null);
    },
    find: (target: unknown, options: { where: Row }) => {
      check(target);
      return Promise.resolve(
        rows
          .filter((r) => matches(r, options.where))
          .sort(newestFirst)
          .map((r) => ({ ...r })),
      );
    },
    insert: (target: unknown, values: Row) => {
      check(target);
      rows.push({
        id: randomUUID(),
        attempts: 0,
        usedAt: null,
        sentAt: null,
        ...values,
      });
      return Promise.resolve();
    },
    update: (target: unknown, id: string, values: Row) => {
      check(target);
      rows = rows.map((r) => (r.id === id ? { ...r, ...values } : r));
      return Promise.resolve();
    },
    delete: (target: unknown, where: Row) => {
      check(target);
      rows = rows.filter((r) => !matches(r, where));
      return Promise.resolve();
    },
  };

  const state = { openTransactions: 0 };
  const dataSource = {
    manager,
    transaction: async <T>(work: (m: typeof manager) => Promise<T>) => {
      const snapshot = rows.map((r) => ({ ...r }));
      state.openTransactions++;
      try {
        return await work(manager);
      } catch (error) {
        rows = snapshot;
        throw error;
      } finally {
        state.openTransactions--;
      }
    },
  };

  return {
    dataSource: dataSource as unknown as DataSource,
    rows: () => rows,
    locks,
    state,
  };
}

class FailingMailTransport extends MailService {
  send(): Promise<void> {
    return Promise.reject(new Error('provider down'));
  }
}

function setup(mail: MailService = new InMemoryMailTransport()) {
  const db = fakeDataSource();
  const config = { get: () => 'test-secret' } as unknown as ConfigService;
  const service = new EmailCodeService(db.dataSource, mail, config);
  return { ...db, service, mail };
}

function codeIn(mail: Pick<MailMessage, 'text'>): string {
  const match = /\b(\d{6})\b/.exec(mail.text);
  if (!match) throw new Error(`No code in ${mail.text}`);
  return match[1];
}

async function status(promise: Promise<unknown>): Promise<HttpException> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof HttpException) return error;
    throw error;
  }
  throw new Error('Expected an HTTP error');
}

describe('EmailCodeService', () => {
  const start = Date.UTC(2026, 9, 14, 12, 0, 0);
  let now: number;

  beforeEach(() => {
    now = start;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const later = (ms: number) => {
    now += ms;
  };

  describe('issue', () => {
    it('mails a 6-digit code and stores only its hash', async () => {
      const { service, mail, rows } = setup();
      await service.issue(USER, EmailCodePurpose.VERIFY_EMAIL);

      const sent = (mail as InMemoryMailTransport).sent;
      expect(sent).toHaveLength(1);
      expect(sent[0].to).toBe(USER.email);
      const code = codeIn(sent[0]);
      expect(code).toMatch(/^\d{6}$/);
      expect(sent[0].html).toContain(code);

      expect(rows()).toHaveLength(1);
      const row = rows()[0];
      expect(row.userId).toBe(USER.id);
      expect(row.purpose).toBe(EmailCodePurpose.VERIFY_EMAIL);
      expect(row.codeHash).toMatch(/^[0-9a-f]{64}$/);
      expect(JSON.stringify(row)).not.toContain(code);
    });

    it('writes the code to the log when there is no mail key', async () => {
      const log = jest.spyOn(Logger.prototype, 'log').mockImplementation();
      const { service } = setup(createMailTransport(() => undefined));
      await service.issue(USER, EmailCodePurpose.VERIFY_EMAIL);

      expect(log).toHaveBeenCalledTimes(1);
      const code = codeIn({ text: String(log.mock.calls[0][0]) });
      await service.verify(USER.id, EmailCodePurpose.VERIFY_EMAIL, code);
    });

    it('expires codes 15 minutes after issue and says so in the mail', async () => {
      const { service, mail, rows } = setup();
      const { expiresAt } = await service.issue(
        USER,
        EmailCodePurpose.VERIFY_EMAIL,
      );
      expect(expiresAt.getTime()).toBe(start + 15 * MINUTE);
      expect((rows()[0].expiresAt as Date).getTime()).toBe(start + 15 * MINUTE);
      const sent = (mail as InMemoryMailTransport).sent[0];
      expect(sent.text).toContain('15 minutes');
      expect(sent.text).toContain("If this wasn't you, ignore this email.");
      expect(sent.html).toContain('15 minutes');
      expect(sent.html).not.toMatch(/<a\b|<img\b/i);
    });

    it.each([
      [
        EmailCodePurpose.VERIFY_EMAIL,
        'Your LiftBig Macros verification code',
        'Your code to confirm your email is',
      ],
      [
        EmailCodePurpose.RESET_PASSWORD,
        'Your LiftBig Macros password reset code',
        'Your code to reset your password is',
      ],
    ])(
      'says in the %s mail what the code is for',
      async (purpose, subject, intro) => {
        const { service, mail } = setup();
        await service.issue(USER, purpose);
        const sent = (mail as InMemoryMailTransport).sent[0];
        expect(sent.subject).toBe(subject);
        expect(sent.text).toContain(`${intro} ${codeIn(sent)}.`);
        expect(sent.html).toContain(intro);
      },
    );

    it('locks the user row so concurrent requests count against one limit', async () => {
      const { service, locks } = setup();
      await service.issue(USER, EmailCodePurpose.VERIFY_EMAIL);
      expect(locks[0]).toEqual({ entity: 'User', mode: 'pessimistic_write' });
    });

    it('allows one request per 60 seconds per user and purpose', async () => {
      const { service } = setup();
      await service.issue(USER, EmailCodePurpose.VERIFY_EMAIL);
      later(20_000);

      const error = await status(
        service.issue(USER, EmailCodePurpose.VERIFY_EMAIL),
      );
      expect(error.getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
      expect(error.getResponse()).toMatchObject({ retryAfterSeconds: 40 });

      // The other purpose has its own limit
      await service.issue(USER, EmailCodePurpose.RESET_PASSWORD);

      later(40_000);
      await service.issue(USER, EmailCodePurpose.VERIFY_EMAIL);
    });

    it('allows 5 requests per hour per user and purpose', async () => {
      const { service } = setup();
      for (let i = 0; i < 5; i++) {
        await service.issue(USER, EmailCodePurpose.VERIFY_EMAIL);
        later(2 * MINUTE);
      }
      // First request was 10 minutes ago; it leaves the window in 50
      const error = await status(
        service.issue(USER, EmailCodePurpose.VERIFY_EMAIL),
      );
      expect(error.getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
      expect(error.getResponse()).toMatchObject({ retryAfterSeconds: 50 * 60 });

      later(50 * MINUTE);
      await service.issue(USER, EmailCodePurpose.VERIFY_EMAIL);
    });

    it('counts used codes towards the hourly limit', async () => {
      const { service, mail } = setup();
      for (let i = 0; i < 5; i++) {
        await service.issue(USER, EmailCodePurpose.VERIFY_EMAIL);
        const code = codeIn((mail as InMemoryMailTransport).sent[i]);
        await service.verify(USER.id, EmailCodePurpose.VERIFY_EMAIL, code);
        later(MINUTE);
      }
      const error = await status(
        service.issue(USER, EmailCodePurpose.VERIFY_EMAIL),
      );
      expect(error.getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    });

    it('drops rows that fell out of the 24-hour window', async () => {
      const { service, rows } = setup();
      await service.issue(USER, EmailCodePurpose.VERIFY_EMAIL);
      later(24 * 60 * MINUTE);
      await service.issue(USER, EmailCodePurpose.VERIFY_EMAIL);
      expect(rows()).toHaveLength(1);
      expect((rows()[0].createdAt as Date).getTime()).toBe(now);
    });

    it('stores no code when the mail cannot be sent (503)', async () => {
      const { service, rows } = setup(new FailingMailTransport());
      const error = await status(
        service.issue(USER, EmailCodePurpose.VERIFY_EMAIL),
      );
      expect(error).toBeInstanceOf(ServiceUnavailableException);
      expect(rows()).toEqual([]);
      // The failed request doesn't count, so the next one is not a 429
      await expect(
        service.issue(USER, EmailCodePurpose.VERIFY_EMAIL),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    });

    it('keeps the previous code live when the replacement cannot be sent', async () => {
      const mail = new InMemoryMailTransport();
      const { service } = setup(mail);
      await service.issue(USER, EmailCodePurpose.VERIFY_EMAIL);
      const code = codeIn(mail.sent[0]);

      jest
        .spyOn(mail, 'send')
        .mockRejectedValueOnce(new Error('provider down'));
      later(MINUTE);
      await expect(
        service.issue(USER, EmailCodePurpose.VERIFY_EMAIL),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);

      await service.verify(USER.id, EmailCodePurpose.VERIFY_EMAIL, code);
    });

    it('sends the mail only after the transaction has committed', async () => {
      const mail = new InMemoryMailTransport();
      const { service, state, rows } = setup(mail);
      const during: { open: number; stored: number }[] = [];
      jest.spyOn(mail, 'send').mockImplementation(() => {
        during.push({ open: state.openTransactions, stored: rows().length });
        return Promise.resolve();
      });
      await service.issue(USER, EmailCodePurpose.VERIFY_EMAIL);
      expect(during).toEqual([{ open: 0, stored: 1 }]);
    });

    it('holds off a second request while the first mail is being sent', async () => {
      const mail = new InMemoryMailTransport();
      const { service } = setup(mail);
      let second: HttpException | undefined;
      jest.spyOn(mail, 'send').mockImplementationOnce(async () => {
        second = await status(
          service.issue(USER, EmailCodePurpose.VERIFY_EMAIL),
        );
        throw new Error('provider down');
      });
      await expect(
        service.issue(USER, EmailCodePurpose.VERIFY_EMAIL),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(second?.getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    });

    it('stops with a 404 before writing when the account is gone', async () => {
      const { service, rows, mail } = setup();
      const error = await status(
        service.issue(
          { id: randomUUID(), email: 'gone@example.com' },
          EmailCodePurpose.VERIFY_EMAIL,
        ),
      );
      expect(error).toBeInstanceOf(NotFoundException);
      expect(rows()).toEqual([]);
      expect((mail as InMemoryMailTransport).sent).toEqual([]);
    });
  });

  describe('verify', () => {
    async function issued() {
      const ctx = setup();
      await ctx.service.issue(USER, EmailCodePurpose.VERIFY_EMAIL);
      const code = codeIn((ctx.mail as InMemoryMailTransport).sent[0]);
      const wrong = code === '000000' ? '111111' : '000000';
      return { ...ctx, code, wrong };
    }

    it('accepts the right code once', async () => {
      const { service, code, rows } = await issued();
      await service.verify(USER.id, EmailCodePurpose.VERIFY_EMAIL, code);
      expect(rows()[0].usedAt).toBeInstanceOf(Date);

      const again = await status(
        service.verify(USER.id, EmailCodePurpose.VERIFY_EMAIL, code),
      );
      expect(again).toBeInstanceOf(ConflictException);
    });

    it('only accepts the code for its purpose', async () => {
      const { service, code } = await issued();
      const error = await status(
        service.verify(USER.id, EmailCodePurpose.RESET_PASSWORD, code),
      );
      expect(error).toBeInstanceOf(ConflictException);
      await service.verify(USER.id, EmailCodePurpose.VERIFY_EMAIL, code);
    });

    it('counts attempts down on wrong codes and ends the code on the 5th', async () => {
      const { service, code, wrong } = await issued();
      for (const attemptsLeft of [4, 3, 2, 1]) {
        const error = await status(
          service.verify(USER.id, EmailCodePurpose.VERIFY_EMAIL, wrong),
        );
        expect(error).toBeInstanceOf(BadRequestException);
        expect(error.getResponse()).toMatchObject({ attemptsLeft });
      }
      const fifth = await status(
        service.verify(USER.id, EmailCodePurpose.VERIFY_EMAIL, wrong),
      );
      expect(fifth).toBeInstanceOf(ConflictException);

      // Even the right code no longer works
      const right = await status(
        service.verify(USER.id, EmailCodePurpose.VERIFY_EMAIL, code),
      );
      expect(right).toBeInstanceOf(ConflictException);
    });

    it('counts a malformed code as a wrong entry', async () => {
      const { service } = await issued();
      const error = await status(
        service.verify(USER.id, EmailCodePurpose.VERIFY_EMAIL, '12ab'),
      );
      expect(error.getResponse()).toMatchObject({ attemptsLeft: 4 });
    });

    it('rejects an expired code with 409', async () => {
      const { service, code } = await issued();
      later(15 * MINUTE);
      const error = await status(
        service.verify(USER.id, EmailCodePurpose.VERIFY_EMAIL, code),
      );
      expect(error).toBeInstanceOf(ConflictException);
    });

    it('rejects with 409 when no code was issued', async () => {
      const { service } = setup();
      const error = await status(
        service.verify(USER.id, EmailCodePurpose.VERIFY_EMAIL, '123456'),
      );
      expect(error).toBeInstanceOf(ConflictException);
    });

    it('replaces the old code with a new one', async () => {
      const { service, mail, code } = await issued();
      later(MINUTE);
      await service.issue(USER, EmailCodePurpose.VERIFY_EMAIL);
      const newCode = codeIn((mail as InMemoryMailTransport).sent[1]);

      if (newCode !== code) {
        const old = await status(
          service.verify(USER.id, EmailCodePurpose.VERIFY_EMAIL, code),
        );
        expect(old).toBeInstanceOf(BadRequestException);
      }
      await service.verify(USER.id, EmailCodePurpose.VERIFY_EMAIL, newCode);
    });

    it('gives a new code a fresh set of attempts', async () => {
      const { service, mail, wrong } = await issued();
      for (let i = 0; i < 5; i++) {
        await status(
          service.verify(USER.id, EmailCodePurpose.VERIFY_EMAIL, wrong),
        );
      }
      later(MINUTE);
      await service.issue(USER, EmailCodePurpose.VERIFY_EMAIL);
      const newCode = codeIn((mail as InMemoryMailTransport).sent[1]);
      const otherWrong = newCode === '000000' ? '111111' : '000000';
      const error = await status(
        service.verify(USER.id, EmailCodePurpose.VERIFY_EMAIL, otherWrong),
      );
      expect(error.getResponse()).toMatchObject({ attemptsLeft: 4 });
    });

    it('locks the user row, then the code row, while checking it', async () => {
      const { service, code, locks } = await issued();
      locks.length = 0;
      await service.verify(USER.id, EmailCodePurpose.VERIFY_EMAIL, code);
      expect(locks).toEqual([
        { entity: 'User', mode: 'pessimistic_write' },
        { entity: 'EmailCode', mode: 'pessimistic_write' },
      ]);
    });
  });

  describe('a code whose mail was not sent', () => {
    const { VERIFY_EMAIL } = EmailCodePurpose;
    const wrongFor = (code: string) =>
      code === '000000' ? '111111' : '000000';

    const setupMail = () => {
      const mail = new InMemoryMailTransport();
      const ctx = setup(mail);
      const enter = (code: string) =>
        ctx.service.verify(USER.id, VERIFY_EMAIL, code).then(
          () => 200,
          (error: HttpException) => error.getStatus(),
        );
      const issue = () => ctx.service.issue(USER, VERIFY_EMAIL);
      // The next send: does this while the mail is under way, then fails
      const failNextSend = (during: (code: string) => Promise<void>) =>
        jest.spyOn(mail, 'send').mockImplementationOnce(async (message) => {
          await during(codeIn(message));
          throw new Error('provider down');
        });
      return { ...ctx, mail, enter, issue, failNextSend };
    };

    it('is never checked, however often sending fails', async () => {
      const { enter, issue, failNextSend, rows } = setupMail();
      const answers: number[] = [];
      for (let i = 0; i < 6; i++) {
        let unsent = '';
        failNextSend(async (code) => {
          unsent = code;
          answers.push(await enter(wrongFor(code)), await enter(code));
        });
        await expect(issue()).rejects.toBeInstanceOf(
          ServiceUnavailableException,
        );
        answers.push(await enter(unsent));
      }
      // As when no code was issued
      expect(answers).toEqual(Array(18).fill(409));
      expect(rows()).toEqual([]);
    });

    it('leaves the previous code valid after the failure', async () => {
      const { enter, issue, failNextSend, mail } = setupMail();
      await issue();
      later(MINUTE);
      failNextSend(() => Promise.resolve());
      await expect(issue()).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(await enter(codeIn(mail.sent[0]))).toBe(200);
    });

    it('leaves entries to the previous code until its own mail is sent', async () => {
      const { enter, issue, mail, rows } = setupMail();
      await issue();
      const previous = codeIn(mail.sent[0]);
      later(MINUTE);
      const during: number[] = [];
      let next = '';
      jest.spyOn(mail, 'send').mockImplementationOnce(async (message) => {
        next = codeIn(message);
        during.push(
          await enter(wrongFor(previous)),
          await enter(wrongFor(previous)),
          await enter(previous),
        );
      });
      await issue();
      expect(during).toEqual([400, 400, 200]);
      expect(rows().map((row) => row.attempts)).toEqual([2, 0]);
      expect(await enter(next)).toBe(200);
    });

    it('loses no wrong entry from the count when sending fails', async () => {
      const { enter, issue, failNextSend, mail, rows } = setupMail();
      await issue();
      const previous = codeIn(mail.sent[0]);
      later(MINUTE);
      for (let i = 0; i < 2; i++) {
        failNextSend(async () => {
          await enter(wrongFor(previous));
          await enter(wrongFor(previous));
        });
        await expect(issue()).rejects.toBeInstanceOf(
          ServiceUnavailableException,
        );
      }
      expect(rows().map((row) => row.attempts)).toEqual([4]);
      expect(await enter(wrongFor(previous))).toBe(409);
    });

    it('counts towards the 60 seconds but not as the 5th request of the hour', async () => {
      const { issue, mail } = setupMail();
      for (let i = 0; i < 4; i++) {
        await issue();
        later(MINUTE);
      }
      await new Promise<void>((started) => {
        jest.spyOn(mail, 'send').mockImplementationOnce(() => {
          started();
          return new Promise<void>(() => {});
        });
        void issue();
      });
      later(10_000);
      const parallel = await status(issue());
      expect(parallel.getResponse()).toMatchObject({ retryAfterSeconds: 50 });

      // The next one is the 5th sent; the first was sent 5 minutes ago
      later(50_000);
      await issue();
      const sixth = await status(issue());
      expect(sixth.getResponse()).toMatchObject({ retryAfterSeconds: 55 * 60 });
    });

    it('stays refused when the process stops before the send, and holds off requests for 60 seconds only', async () => {
      const { enter, issue, mail, rows } = setupMail();
      // A send that never comes back stands for the stopped process
      const abandoned = await new Promise<string>((started) => {
        jest.spyOn(mail, 'send').mockImplementationOnce((message) => {
          started(codeIn(message));
          return new Promise<void>(() => {});
        });
        void issue();
      });
      expect(rows()).toHaveLength(1);
      expect(await enter(abandoned)).toBe(409);

      later(30_000);
      const early = await status(issue());
      expect(early.getResponse()).toMatchObject({ retryAfterSeconds: 30 });

      // Nor is it one of the 5 requests per hour
      later(30_000);
      for (let i = 0; i < 5; i++) {
        await issue();
        later(MINUTE);
      }
      const sixth = await status(issue());
      expect(sixth.getResponse()).toMatchObject({ retryAfterSeconds: 55 * 60 });
      expect(await enter(codeIn(mail.sent[4]))).toBe(200);
    });
  });

  describe('limit on wrong entries across codes', () => {
    const { VERIFY_EMAIL, RESET_PASSWORD } = EmailCodePurpose;
    const HOUR = 60 * MINUTE;
    const DAY = 24 * HOUR;
    type Context = ReturnType<typeof setup>;

    const sentBy = ({ mail }: Context) => (mail as InMemoryMailTransport).sent;
    const wrongFor = (code: string) =>
      code === '000000' ? '111111' : '000000';

    // Mails a code, enters this many wrong ones and moves on a minute
    const spend = async (
      ctx: Context,
      wrongEntries: number,
      purpose = VERIFY_EMAIL,
      user = USER,
    ) => {
      await ctx.service.issue(user, purpose);
      const code = codeIn(sentBy(ctx).at(-1)!);
      const answers: HttpException[] = [];
      for (let i = 0; i < wrongEntries; i++) {
        answers.push(
          await status(ctx.service.verify(user.id, purpose, wrongFor(code))),
        );
      }
      later(MINUTE);
      return { code, answers };
    };

    const expectCapped = (error: HttpException, seconds: number) => {
      expect(error.getResponse()).toEqual({
        statusCode: 429,
        message: `Too many wrong codes. Try again in ${seconds} s.`,
        retryAfterSeconds: seconds,
      });
      expect(error.getStatus()).toBe(429);
    };

    it('answers 429 to a wrong and the right code after 3 codes with 5 wrong entries', async () => {
      const ctx = setup();
      await spend(ctx, 5);
      await spend(ctx, 5);
      const { code, answers } = await spend(ctx, 5);
      expect(answers.map((a) => a.getStatus())).toEqual([
        400, 400, 400, 400, 409,
      ]);

      // The first code was mailed 3 minutes ago
      const stored = structuredClone(ctx.rows());
      for (const entry of [wrongFor(code), code, '12ab']) {
        const error = await status(
          ctx.service.verify(USER.id, VERIFY_EMAIL, entry),
        );
        expectCapped(error, (DAY - 3 * MINUTE) / 1000);
      }
      expect(ctx.rows()).toEqual(stored);
    });

    it('refuses the right code even when that code is still valid', async () => {
      const ctx = setup();
      await spend(ctx, 4);
      await spend(ctx, 5);
      await spend(ctx, 5);
      const { code, answers } = await spend(ctx, 1);
      expect(answers[0]).toBeInstanceOf(ConflictException);
      const error = await status(
        ctx.service.verify(USER.id, VERIFY_EMAIL, code),
      );
      expectCapped(error, (DAY - 4 * MINUTE) / 1000);
      expect(ctx.rows().every((row) => row.usedAt === null)).toBe(true);
    });

    it('counts attemptsLeft down to the limit and answers 409 to the entry that reaches it', async () => {
      const ctx = setup();
      await spend(ctx, 5);
      await spend(ctx, 5);
      const third = await spend(ctx, 2);
      expect(third.answers.map((a) => a.getResponse())).toMatchObject([
        { attemptsLeft: 4 },
        { attemptsLeft: 3 },
      ]);
      // 12 entries so far: this code has 5 tries, but the day has only 3 left
      const { code, answers } = await spend(ctx, 3);
      expect(answers.map((a) => a.getResponse())).toMatchObject([
        { statusCode: 400, attemptsLeft: 2 },
        { statusCode: 400, attemptsLeft: 1 },
        {
          statusCode: 409,
          message: 'This code is no longer valid. Request a new one.',
        },
      ]);
      const next = await status(
        ctx.service.verify(USER.id, VERIFY_EMAIL, code),
      );
      expectCapped(next, (DAY - 4 * MINUTE) / 1000);
    });

    it('still takes the right code after 14 wrong entries', async () => {
      const ctx = setup();
      await spend(ctx, 5);
      await spend(ctx, 5);
      const { code } = await spend(ctx, 4);
      await ctx.service.verify(USER.id, VERIFY_EMAIL, code);
    });

    it('mails no new code at the limit, inside the 60 seconds or after', async () => {
      const ctx = setup();
      for (let i = 0; i < 3; i++) await spend(ctx, 5);
      const stored = structuredClone(ctx.rows());
      later(-30_000);
      const early = await status(ctx.service.issue(USER, VERIFY_EMAIL));
      expectCapped(early, (DAY - 2.5 * MINUTE) / 1000);
      later(30_000);
      const error = await status(ctx.service.issue(USER, VERIFY_EMAIL));
      expectCapped(error, (DAY - 3 * MINUTE) / 1000);
      expect(sentBy(ctx)).toHaveLength(3);
      expect(ctx.rows()).toEqual(stored);
    });

    it('counts each purpose and each account on its own', async () => {
      const ctx = setup();
      for (let i = 0; i < 3; i++) await spend(ctx, 5);
      expectCapped(
        await status(ctx.service.issue(USER, VERIFY_EMAIL)),
        (DAY - 3 * MINUTE) / 1000,
      );

      const reset = await spend(ctx, 1, RESET_PASSWORD);
      expect(reset.answers[0].getResponse()).toMatchObject({ attemptsLeft: 4 });
      await ctx.service.verify(USER.id, RESET_PASSWORD, reset.code);

      const other = await spend(ctx, 1, VERIFY_EMAIL, OTHER_USER);
      expect(other.answers[0].getResponse()).toMatchObject({ attemptsLeft: 4 });
      await ctx.service.verify(OTHER_USER.id, VERIFY_EMAIL, other.code);
    });

    it('lifts the limit once enough counted codes are 24 hours old', async () => {
      const ctx = setup();
      for (let i = 0; i < 3; i++) await spend(ctx, 5);
      now = start + DAY - 1;
      expectCapped(await status(ctx.service.issue(USER, VERIFY_EMAIL)), 1);

      // The first code has left: 10 entries still count, so 5 more are free
      now = start + DAY;
      const { answers } = await spend(ctx, 5);
      expect(answers.map((a) => a.getStatus())).toEqual([
        400, 400, 400, 400, 409,
      ]);
      now = start + DAY;
      expectCapped(await status(ctx.service.issue(USER, VERIFY_EMAIL)), 60);
      // A minute later the second code has left as well
      now = start + DAY + MINUTE;
      await ctx.service.issue(USER, VERIFY_EMAIL);
    });

    it('waits for a code whose entries count, not for an older one without any', async () => {
      const ctx = setup();
      await spend(ctx, 0);
      for (let i = 0; i < 3; i++) await spend(ctx, 5);
      // The code mailed at minute 1 is the first that lowers the count
      const error = await status(ctx.service.issue(USER, VERIFY_EMAIL));
      expectCapped(error, (DAY - 3 * MINUTE) / 1000);
    });

    it('counts entries on codes from earlier hours', async () => {
      const ctx = setup();
      await spend(ctx, 5);
      later(5 * HOUR);
      await spend(ctx, 5);
      later(5 * HOUR);
      await spend(ctx, 5);
      const error = await status(ctx.service.issue(USER, VERIFY_EMAIL));
      expectCapped(error, (14 * HOUR - 3 * MINUTE) / 1000);
    });

    it('keeps codes for 24 hours, then drops them', async () => {
      const ctx = setup();
      await ctx.service.issue(USER, VERIFY_EMAIL);
      later(61 * MINUTE);
      await ctx.service.issue(USER, VERIFY_EMAIL);
      expect(ctx.rows()).toHaveLength(2);
      now = start + DAY;
      await ctx.service.issue(USER, VERIFY_EMAIL);
      expect(
        ctx.rows().map((row) => (row.createdAt as Date).getTime() - start),
      ).toEqual([61 * MINUTE, DAY]);
    });

    it('counts only the last hour towards the 5 requests per hour', async () => {
      const ctx = setup();
      for (let i = 0; i < 5; i++) await spend(ctx, 0);
      later(HOUR);
      for (let i = 0; i < 5; i++) await spend(ctx, 0);
      const error = await status(ctx.service.issue(USER, VERIFY_EMAIL));
      expect(error.getStatus()).toBe(429);
      expect(error.getResponse()).toMatchObject({ retryAfterSeconds: 55 * 60 });
      expect(error.message).toContain('Too many codes requested');
    });

    it('takes neither a used nor a replaced code while their rows are kept', async () => {
      const ctx = setup();
      const replaced = await spend(ctx, 0);
      const used = await spend(ctx, 0);
      await ctx.service.verify(USER.id, VERIFY_EMAIL, used.code);
      for (const wait of [0, 2 * HOUR]) {
        later(wait);
        for (const { code } of [replaced, used]) {
          const error = await status(
            ctx.service.verify(USER.id, VERIFY_EMAIL, code),
          );
          expect(error).toBeInstanceOf(ConflictException);
        }
      }
    });
  });
});
