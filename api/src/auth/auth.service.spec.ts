import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { FindOperator, IsNull } from 'typeorm';
import { EmailCodePurpose } from '../email-codes/email-code.entity';
import { EmailCodeService } from '../email-codes/email-code.service';
import { AuthService } from './auth.service';
import { AuthSessionService } from './auth-session.service';
import { User } from './user.entity';

// The real module, copied so that a test can watch compare()
jest.mock('bcryptjs', () => ({
  ...jest.requireActual<object>('bcryptjs'),
  __esModule: true,
}));

const HOUR = 60 * 60_000;

// The condition the expired accounts are removed by
interface ExpiredWhere {
  emailVerifiedAt: FindOperator<Date>;
  createdAt: FindOperator<Date>;
}

interface UnconfirmedWhere {
  id: string;
  emailVerifiedAt: FindOperator<Date>;
}

const tooMany = () =>
  new HttpException(
    { statusCode: 429, retryAfterSeconds: 30 },
    HttpStatus.TOO_MANY_REQUESTS,
  );

async function caught(promise: Promise<unknown>): Promise<HttpException> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof HttpException) return error;
    throw error;
  }
  throw new Error('Expected an HTTP error');
}

describe('AuthService', () => {
  let service: AuthService;
  let users: User[];
  let codes: { issue: jest.Mock; verify: jest.Mock };
  let sessions: { start: jest.Mock; refresh: jest.Mock; revoke: jest.Mock };
  let repo: Record<
    'create' | 'save' | 'delete' | 'update' | 'createQueryBuilder',
    jest.Mock
  >;
  let locks: unknown[];
  let manager: unknown;
  let sign: jest.Mock;
  let logged: jest.SpyInstance[];

  beforeEach(async () => {
    logged = (['log', 'warn', 'error'] as const).map((level) =>
      jest.spyOn(Logger.prototype, level).mockImplementation(),
    );
    users = [];
    locks = [];
    const byEmail = (email: string) => users.find((u) => u.email === email);
    const queryBuilder = () => {
      let email = '';
      const qb = {
        addSelect: () => qb,
        where: (_sql: string, params: { email: string }) => {
          email = params.email;
          return qb;
        },
        getOne: () => Promise.resolve(byEmail(email) ?? null),
      };
      return qb;
    };
    repo = {
      create: jest.fn((values: Partial<User>) => ({ ...values })),
      save: jest.fn((user: User) => {
        if (byEmail(user.email)) {
          return Promise.reject(
            Object.assign(new Error('dup'), { code: '23505' }),
          );
        }
        user.id = `id-${user.email}`;
        users.push({
          ...user,
          tokenVersion: 0,
          failedPasswordAttempts: 0,
          passwordLockedUntil: null,
          emailVerifiedAt: null,
          createdAt: user.createdAt ?? new Date(Date.now()),
        });
        return Promise.resolve(user);
      }),
      delete: jest.fn((where: UnconfirmedWhere | ExpiredWhere) => {
        const before = users.length;
        users = users.filter(
          (u) =>
            u.emailVerifiedAt ||
            ('id' in where
              ? u.id !== where.id
              : u.createdAt > where.createdAt.value),
        );
        return Promise.resolve({ affected: before - users.length });
      }),
      update: jest.fn((id: string, values: Partial<User>) => {
        const affected = users.filter((u) => u.id === id).length;
        users = users.map((u) => (u.id === id ? { ...u, ...values } : u));
        return Promise.resolve({ affected });
      }),
      createQueryBuilder: jest.fn(queryBuilder),
    };
    // Transactions run on the same in-memory users and undo their writes when
    // they throw. findOne records its lock and returns the selected columns.
    manager = {
      findOne: (
        _entity: unknown,
        options: {
          where: { id?: string; email?: string };
          select: Partial<Record<keyof User, boolean>>;
          lock?: unknown;
        },
      ) => {
        locks.push(options.lock);
        const { id, email } = options.where;
        const found = users.find((u) =>
          id === undefined ? u.email === email : u.id === id,
        );
        if (!found) return Promise.resolve(null);
        return Promise.resolve(
          Object.fromEntries(
            Object.entries(found).filter(
              ([column]) => options.select[column as keyof User],
            ),
          ),
        );
      },
      update: (_entity: unknown, id: string, values: Partial<User>) =>
        repo.update(id, values) as Promise<void>,
    };
    codes = {
      issue: jest.fn(() => Promise.resolve({ expiresAt: new Date() })),
      verify: jest.fn(() => Promise.resolve()),
    };
    sessions = {
      start: jest.fn((user: { id: string }) =>
        Promise.resolve(`refresh-${user.id}`),
      ),
      refresh: jest.fn(),
      revoke: jest.fn(() => Promise.resolve()),
    };
    sign = jest.fn((payload: { sub: string }) => `jwt-${payload.sub}`);

    const module: TestingModule = await Test.createTestingModule({
      // No configuration: nothing decides who may register
      providers: [
        AuthService,
        {
          provide: getRepositoryToken(User),
          useValue: {
            ...repo,
            manager: {
              transaction: async (
                work: (m: typeof manager) => Promise<unknown>,
              ) => {
                const before = users;
                try {
                  return await work(manager);
                } catch (error) {
                  users = before;
                  throw error;
                }
              },
            },
          },
        },
        { provide: EmailCodeService, useValue: codes },
        { provide: AuthSessionService, useValue: sessions },
        { provide: JwtService, useValue: { sign } },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    // Nest's own lines while starting
    logged.forEach((spy) => spy.mockClear());
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const addUser = async (
    email: string,
    verified: boolean,
    password = 'secret1',
  ) => {
    const user: User = {
      id: `id-${email}`,
      email,
      tokenVersion: 3,
      failedPasswordAttempts: 0,
      passwordLockedUntil: null,
      passwordHash: await bcrypt.hash(password, 4),
      emailVerifiedAt: verified ? new Date('2026-01-01') : null,
      createdAt: new Date(Date.now()),
    };
    users.push(user);
    return user;
  };
  // Unconfirmed, and created this long ago
  const addUnconfirmed = async (email: string, ageMs: number) => {
    const user = await addUser(email, false);
    user.createdAt = new Date(Date.now() - ageMs);
    return user;
  };
  const output = () =>
    JSON.stringify(logged.flatMap((spy) => spy.mock.calls as unknown[]));

  describe('register', () => {
    const dto = { email: 'jane@example.com', password: 'secret1' };

    it('creates the account unverified, mails a code and returns no token', async () => {
      const result = await service.register(dto);
      expect(result).toEqual({
        verificationRequired: true,
        email: 'jane@example.com',
      });
      expect(users).toHaveLength(1);
      expect(users[0].emailVerifiedAt).toBeNull();
      expect(codes.issue).toHaveBeenCalledTimes(1);
      expect(codes.issue).toHaveBeenCalledWith(
        expect.objectContaining({ id: users[0].id, email: dto.email }),
        EmailCodePurpose.VERIFY_EMAIL,
      );
      expect(sessions.start).not.toHaveBeenCalled();
    });

    it('stores a salted bcrypt hash, never the password', async () => {
      await service.register(dto);
      await service.register({ ...dto, email: 'joe@example.com' });
      expect(JSON.stringify(users)).not.toContain(dto.password);
      expect(await bcrypt.compare(dto.password, users[0].passwordHash)).toBe(
        true,
      );
      expect(users[0].passwordHash).not.toBe(users[1].passwordHash);
      expect(bcrypt.getRounds(users[0].passwordHash)).toBe(10);
    });

    it('rejects a taken email with 409, verified or not, and sends nothing', async () => {
      await addUser(dto.email, false);
      await addUser('done@example.com', true);
      const before = structuredClone(users);
      for (const email of [dto.email, 'done@example.com']) {
        const error = await caught(service.register({ ...dto, email }));
        expect(error).toBeInstanceOf(ConflictException);
        expect(error.message).toBe('Email already exists');
      }
      expect(codes.issue).not.toHaveBeenCalled();
      expect(users).toEqual(before);
    });

    it('removes the new account again when the mail cannot be sent', async () => {
      codes.issue.mockRejectedValueOnce(new ServiceUnavailableException());
      const error = await caught(service.register(dto));
      expect(error).toBeInstanceOf(ServiceUnavailableException);
      expect(users).toEqual([]);
    });

    it('keeps an account confirmed while that mail was failing', async () => {
      codes.issue.mockImplementationOnce(() => {
        users[0].emailVerifiedAt = new Date();
        return Promise.reject(new ServiceUnavailableException());
      });
      const error = await caught(service.register(dto));
      expect(error).toBeInstanceOf(ServiceUnavailableException);
      expect(users).toHaveLength(1);
      expect(repo.delete).toHaveBeenLastCalledWith({
        id: users[0].id,
        emailVerifiedAt: IsNull(),
      });
    });

    it('passes on any other database error', async () => {
      repo.save.mockRejectedValueOnce(new Error('db down'));
      await expect(service.register(dto)).rejects.toThrow('db down');
      expect(codes.issue).not.toHaveBeenCalled();
    });
  });

  describe('verifyEmail', () => {
    it('marks the account verified and signs in on the right code', async () => {
      const user = await addUser('a@example.com', false);
      const result = await service.verifyEmail('a@example.com', '123456');
      expect(codes.verify).toHaveBeenCalledWith(
        user.id,
        EmailCodePurpose.VERIFY_EMAIL,
        '123456',
      );
      expect(result).toEqual({
        access_token: `jwt-${user.id}`,
        refresh_token: `refresh-${user.id}`,
        user: { id: user.id, email: 'a@example.com' },
      });
      expect(users[0].emailVerifiedAt).toBeInstanceOf(Date);
    });

    it('passes on a wrong or spent code and leaves the account unverified', async () => {
      await addUser('a@example.com', false);
      codes.verify.mockRejectedValueOnce(
        new BadRequestException({ attemptsLeft: 2 }),
      );
      const wrong = await caught(service.verifyEmail('a@example.com', '1'));
      expect(wrong.getResponse()).toMatchObject({ attemptsLeft: 2 });

      codes.verify.mockRejectedValueOnce(new ConflictException());
      const spent = await caught(service.verifyEmail('a@example.com', '1'));
      expect(spent).toBeInstanceOf(ConflictException);
      expect(users[0].emailVerifiedAt).toBeNull();
      expect(sessions.start).not.toHaveBeenCalled();
    });

    it('answers an unknown or already verified email like a first wrong code', async () => {
      await addUser('done@example.com', true);
      for (const email of ['nobody@example.com', 'done@example.com']) {
        const error = await caught(service.verifyEmail(email, '123456'));
        expect(error).toBeInstanceOf(BadRequestException);
        expect(error.getResponse()).toEqual({
          statusCode: 400,
          message: 'Wrong code',
          attemptsLeft: 4,
        });
      }
      expect(codes.verify).not.toHaveBeenCalled();
      expect(sessions.start).not.toHaveBeenCalled();
    });
  });

  describe('resendVerification', () => {
    it('mails a new code to an unverified account', async () => {
      const user = await addUser('a@example.com', false);
      await service.resendVerification('a@example.com');
      expect(codes.issue).toHaveBeenCalledWith(
        expect.objectContaining({ id: user.id, email: user.email }),
        EmailCodePurpose.VERIFY_EMAIL,
      );
    });

    it('does nothing for an unknown or verified email', async () => {
      await addUser('done@example.com', true);
      await service.resendVerification('nobody@example.com');
      await service.resendVerification('done@example.com');
      expect(codes.issue).not.toHaveBeenCalled();
    });

    it('passes on the request limit', async () => {
      await addUser('a@example.com', false);
      codes.issue.mockRejectedValueOnce(tooMany());
      const error = await caught(service.resendVerification('a@example.com'));
      expect(error.getStatus()).toBe(429);
      expect(error.getResponse()).toMatchObject({ retryAfterSeconds: 30 });
    });

    it('stays quiet when the account vanished meanwhile', async () => {
      await addUser('a@example.com', false);
      codes.issue.mockRejectedValueOnce(new NotFoundException());
      await service.resendVerification('a@example.com');
    });
  });

  describe('login', () => {
    it('signs in a verified account', async () => {
      const user = await addUser('a@example.com', true);
      const result = await service.login({
        email: 'a@example.com',
        password: 'secret1',
      });
      expect(result).toEqual({
        access_token: `jwt-${user.id}`,
        refresh_token: `refresh-${user.id}`,
        user: { id: user.id, email: 'a@example.com' },
      });
      expect(sessions.start).toHaveBeenCalledWith(
        expect.objectContaining({ id: user.id, tokenVersion: 3 }),
      );
      expect(codes.issue).not.toHaveBeenCalled();
    });

    it('signs only the id, the email and the token version', async () => {
      const user = await addUser('a@example.com', true);
      await service.login({ email: 'a@example.com', password: 'secret1' });
      expect(sign).toHaveBeenCalledWith({
        sub: user.id,
        email: 'a@example.com',
        ver: 3,
      });
    });

    it('answers a wrong password and an unknown email with the same 401', async () => {
      await addUser('a@example.com', true);
      await addUser('new@example.com', false);
      for (const email of [
        'a@example.com',
        'new@example.com',
        'nobody@example.com',
      ]) {
        const error = await caught(
          service.login({ email, password: 'wrong-pass' }),
        );
        expect(error).toBeInstanceOf(UnauthorizedException);
        expect(error.getResponse()).toEqual({
          statusCode: 401,
          message: 'Invalid credentials',
          error: 'Unauthorized',
        });
      }
      expect(codes.issue).not.toHaveBeenCalled();
      expect(sessions.start).not.toHaveBeenCalled();
    });

    it('checks a password for an unknown email too, at the cost of a real one', async () => {
      const compare = jest.spyOn(bcrypt, 'compare');
      await caught(
        service.login({ email: 'nobody@example.com', password: 'secret1' }),
      );
      expect(compare).toHaveBeenCalledTimes(1);
      const [password, hash] = compare.mock.calls[0];
      expect(password).toBe('secret1');
      // A valid hash: bcrypt answers at once for anything else
      expect(hash).toMatch(/^\$2[aby]\$10\$[./A-Za-z0-9]{53}$/);
    });

    // bcrypt reads 72 bytes, so it matches these passwords
    it.each([
      ['verified', 'a'.repeat(72), true],
      ['verified, multi-byte', 'é'.repeat(36), true],
      ['unverified', 'a'.repeat(72), false],
    ])(
      'answers 72 right bytes and one more as a wrong password (%s)',
      async (_name, longest, verified) => {
        const user = await addUser('a@example.com', verified);
        user.passwordHash = await bcrypt.hash(longest, 4);
        const login = (password: string) =>
          caught(service.login({ email: 'a@example.com', password }));
        const wrong = await login('wrong-pass');
        const compare = jest.spyOn(bcrypt, 'compare').mockClear();
        const tooLong = await login(`${longest}x`);
        expect(tooLong).toBeInstanceOf(UnauthorizedException);
        expect(tooLong.getResponse()).toEqual(wrong.getResponse());
        expect(compare).toHaveBeenCalledTimes(1);
        expect(codes.issue).not.toHaveBeenCalled();
        expect(sessions.start).not.toHaveBeenCalled();
      },
    );

    it('signs in with a password of exactly 72 bytes', async () => {
      const user = await addUser('a@example.com', true);
      const password = 'a'.repeat(72);
      user.passwordHash = await bcrypt.hash(password, 4);
      const result = await service.login({ email: 'a@example.com', password });
      expect(result.user.id).toBe(user.id);
    });

    it('answers an unverified account with 403 EMAIL_NOT_VERIFIED and a new code', async () => {
      const user = await addUser('a@example.com', false);
      const error = await caught(
        service.login({ email: 'a@example.com', password: 'secret1' }),
      );
      expect(error).toBeInstanceOf(ForbiddenException);
      expect(error.getResponse()).toEqual({
        statusCode: 403,
        code: 'EMAIL_NOT_VERIFIED',
        message: 'Confirm your email to log in.',
        email: 'a@example.com',
      });
      expect(codes.issue).toHaveBeenCalledWith(
        expect.objectContaining({ id: user.id }),
        EmailCodePurpose.VERIFY_EMAIL,
      );
      expect(sessions.start).not.toHaveBeenCalled();
    });

    it('still answers 403 when no code could be sent', async () => {
      await addUser('a@example.com', false);
      for (const failure of [tooMany(), new ServiceUnavailableException()]) {
        codes.issue.mockRejectedValueOnce(failure);
        const error = await caught(
          service.login({ email: 'a@example.com', password: 'secret1' }),
        );
        expect(error.getStatus()).toBe(403);
        expect(error.getResponse()).toMatchObject({
          code: 'EMAIL_NOT_VERIFIED',
        });
      }
    });
  });

  describe('login limit on wrong passwords', () => {
    const MINUTE = 60_000;
    let now: number;

    beforeEach(() => {
      now = Date.UTC(2026, 9, 14, 12, 0, 0);
      jest.spyOn(Date, 'now').mockImplementation(() => now);
    });

    const login = (password: string, email = 'a@example.com') =>
      service.login({ email, password });
    // The status of each of these many wrong passwords
    const wrongLogins = async (times: number, email?: string) => {
      const answers: number[] = [];
      for (let i = 0; i < times; i++) {
        const error = await caught(login('wrong-pass', email));
        answers.push(error.getStatus());
      }
      return answers;
    };
    const lockedFor = (seconds: number) => ({
      statusCode: 429,
      message: `Too many wrong passwords. Try again in ${seconds} s.`,
      retryAfterSeconds: seconds,
    });

    it('answers wrong passwords 1 to 4 with 401 and the 5th with 429 for 15 minutes', async () => {
      await addUser('a@example.com', true);
      expect(await wrongLogins(4)).toEqual([401, 401, 401, 401]);
      const fifth = await caught(login('wrong-pass'));
      expect(fifth.getStatus()).toBe(429);
      expect(fifth.getResponse()).toEqual(lockedFor(900));
    });

    it('answers every password with that 429 while locked, the right one too, and counts nothing', async () => {
      await addUser('a@example.com', true);
      await wrongLogins(5);
      now += 10 * MINUTE;
      const stored = structuredClone(users);
      for (const password of ['secret1', 'wrong-pass', 'secret1']) {
        const error = await caught(login(password));
        expect(error.getStatus()).toBe(429);
        expect(error.getResponse()).toEqual(lockedFor(300));
      }
      expect(users).toEqual(stored);
      expect(sessions.start).not.toHaveBeenCalled();

      now += 5 * MINUTE - 1;
      const last = await caught(login('secret1'));
      expect(last.getResponse()).toEqual(lockedFor(1));
    });

    it('takes the right password again when the lock has run out', async () => {
      const user = await addUser('a@example.com', true);
      expect((await wrongLogins(5))[4]).toBe(429);
      now += 15 * MINUTE;
      expect((await login('secret1')).user.id).toBe(user.id);
      expect(await wrongLogins(5)).toEqual([401, 401, 401, 401, 429]);
    });

    it('starts a fresh count after a lock that ran out', async () => {
      await addUser('a@example.com', true);
      expect((await wrongLogins(5))[4]).toBe(429);
      now += 15 * MINUTE;
      expect(await wrongLogins(5)).toEqual([401, 401, 401, 401, 429]);
      const error = await caught(login('secret1'));
      expect(error.getResponse()).toEqual(lockedFor(900));
    });

    it('clears the count on a right password', async () => {
      await addUser('a@example.com', true);
      await wrongLogins(4);
      await login('secret1');
      expect(await wrongLogins(5)).toEqual([401, 401, 401, 401, 429]);
    });

    it('counts a password over 72 bytes as a wrong one', async () => {
      const user = await addUser('a@example.com', true);
      const longest = 'a'.repeat(72);
      user.passwordHash = await bcrypt.hash(longest, 4);
      await wrongLogins(4);
      const error = await caught(login(`${longest}x`));
      expect(error.getResponse()).toEqual(lockedFor(900));
    });

    it('counts wrong passwords on an unverified account too', async () => {
      await addUser('a@example.com', false);
      expect(await wrongLogins(5)).toEqual([401, 401, 401, 401, 429]);
      const locked = await caught(login('secret1'));
      expect(locked.getResponse()).toEqual(lockedFor(900));
      expect(codes.issue).not.toHaveBeenCalled();
    });

    it('clears the count of an unverified account on its 403', async () => {
      await addUser('a@example.com', false);
      await wrongLogins(4);
      const error = await caught(login('secret1'));
      expect(error.getResponse()).toMatchObject({ code: 'EMAIL_NOT_VERIFIED' });
      expect(await wrongLogins(5)).toEqual([401, 401, 401, 401, 429]);
    });

    it('keeps a count for each account', async () => {
      await addUser('a@example.com', true);
      const other = await addUser('b@example.com', true);
      await wrongLogins(4);
      expect(await wrongLogins(1, 'b@example.com')).toEqual([401]);
      expect(await wrongLogins(1)).toEqual([429]);
      const result = await login('secret1', 'b@example.com');
      expect(result.user.id).toBe(other.id);
    });

    it('never locks an unknown email, stores nothing and compares once each time', async () => {
      const compare = jest.spyOn(bcrypt, 'compare');
      const answers = await wrongLogins(7, 'nobody@example.com');
      expect(answers).toEqual(Array(7).fill(401));
      expect(compare).toHaveBeenCalledTimes(7);
      expect(repo.update).not.toHaveBeenCalled();
      expect(users).toEqual([]);
    });

    it('compares one password for each login that is not locked', async () => {
      await addUser('a@example.com', true);
      const compare = jest.spyOn(bcrypt, 'compare');
      await wrongLogins(4);
      expect(compare).toHaveBeenCalledTimes(4);
      await login('secret1');
      expect(compare).toHaveBeenCalledTimes(5);
    });

    it('counts under a lock on the account row', async () => {
      await addUser('a@example.com', true);
      await wrongLogins(1);
      expect(locks).toEqual([{ mode: 'pessimistic_write' }]);
      expect(users[0].failedPasswordAttempts).toBe(1);
    });

    it('is lifted by a password reset, which also clears the count', async () => {
      const user = await addUser('a@example.com', true);
      expect((await wrongLogins(5))[4]).toBe(429);
      await service.resetPassword('a@example.com', '123456', 'new-secret');
      expect((await login('new-secret')).user.id).toBe(user.id);

      await wrongLogins(4);
      await service.resetPassword('a@example.com', '123456', 'new-secret');
      expect(await wrongLogins(5)).toEqual([401, 401, 401, 401, 429]);
    });
  });

  describe('an account not confirmed within 24 hours', () => {
    const email = 'a@example.com';
    const password = 'secret1';
    const wrongCode = {
      statusCode: 400,
      message: 'Wrong code',
      attemptsLeft: 4,
    };

    // Whole milliseconds, so that exactly 24 hours can be told from 1 ms less
    beforeEach(() => {
      const now = Date.UTC(2026, 9, 14, 12, 0, 0);
      jest.spyOn(Date, 'now').mockReturnValue(now);
    });

    it('is replaced at exactly 24 hours when the address registers again', async () => {
      await addUnconfirmed(email, 24 * HOUR);
      await service.register({ email, password: 'new-secret' });
      expect(users).toHaveLength(1);
      expect(await bcrypt.compare('new-secret', users[0].passwordHash)).toBe(
        true,
      );
      // As saved, not as the stand-in for the database would fill it in
      const [saved] = repo.save.mock.lastCall as [User];
      expect(saved.createdAt).toEqual(new Date(Date.now()));
      expect(codes.issue).toHaveBeenCalledTimes(1);
    });

    it('still holds the address 1 ms before that', async () => {
      await addUnconfirmed(email, 24 * HOUR - 1);
      const before = structuredClone(users);
      const error = await caught(service.register({ email, password }));
      expect(error).toBeInstanceOf(ConflictException);
      expect(users).toEqual(before);
      expect(codes.issue).not.toHaveBeenCalled();
    });

    it('is removed in one conditional delete, whoever registers', async () => {
      await addUnconfirmed(email, 25 * HOUR);
      const young = await addUnconfirmed('young@example.com', HOUR);
      const confirmed = await addUser('done@example.com', true);
      confirmed.createdAt = new Date('2026-01-01');
      await service.register({ email: 'new@example.com', password });
      expect(users.map((u) => u.email)).toEqual([
        young.email,
        confirmed.email,
        'new@example.com',
      ]);
      expect(repo.delete).toHaveBeenCalledTimes(1);
      const [where] = repo.delete.mock.calls[0] as [ExpiredWhere];
      expect(where.emailVerifiedAt.type).toBe('isNull');
      expect(where.createdAt.type).toBe('lessThanOrEqual');
    });

    it('gets the 401 of an unknown email at login, after one comparison as costly', async () => {
      const user = await addUnconfirmed(email, 24 * HOUR);
      const unknown = await caught(
        service.login({ email: 'nobody@example.com', password }),
      );
      const compare = jest.spyOn(bcrypt, 'compare');
      for (const lockedUntil of [null, new Date(Date.now() + HOUR)]) {
        user.passwordLockedUntil = lockedUntil;
        compare.mockClear();
        const error = await caught(service.login({ email, password }));
        expect(error).toBeInstanceOf(UnauthorizedException);
        expect(error.getResponse()).toEqual(unknown.getResponse());
        expect(compare).toHaveBeenCalledTimes(1);
        expect(compare.mock.calls[0][1]).toMatch(/^\$2[aby]\$10\$/);
      }
      expect(codes.issue).not.toHaveBeenCalled();
      expect(repo.update).not.toHaveBeenCalled();
    });

    it('gets the answers of an unknown email everywhere else, and no mail', async () => {
      await addUnconfirmed(email, 24 * HOUR);
      const before = structuredClone(users);
      await service.resendVerification(email);
      await service.forgotPassword(email);
      for (const attempt of [
        service.verifyEmail(email, '123456'),
        service.resetPassword(email, '123456', 'new-secret'),
      ]) {
        const error = await caught(attempt);
        expect(error.getResponse()).toEqual(wrongCode);
      }
      expect(codes.issue).not.toHaveBeenCalled();
      expect(codes.verify).not.toHaveBeenCalled();
      expect(users).toEqual(before);
    });

    it('is a wrong code when it is removed while the code is checked', async () => {
      await addUnconfirmed(email, 24 * HOUR - 1);
      codes.verify.mockImplementationOnce(() => {
        users = [];
        return Promise.resolve();
      });
      const error = await caught(service.verifyEmail(email, '123456'));
      expect(error.getResponse()).toEqual(wrongCode);
      expect(sessions.start).not.toHaveBeenCalled();
    });

    it('is removed when the API starts', async () => {
      await addUnconfirmed(email, 24 * HOUR);
      const young = await addUnconfirmed('young@example.com', HOUR);
      await service.onApplicationBootstrap();
      expect(users).toEqual([young]);
      expect(output()).toBe('[]');
    });

    it('does not stop the start when it cannot be removed; the log has no values', async () => {
      repo.delete.mockRejectedValueOnce(new Error(`db down for ${email}`));
      await service.onApplicationBootstrap();
      expect(output()).toBe('[["Expired accounts not removed"]]');
    });
  });

  // What the code service answers after too many wrong codes
  it('passes on a 429 for a code and changes nothing', async () => {
    await addUser('new@example.com', false);
    await addUser('done@example.com', true);
    const before = structuredClone(users);
    codes.verify.mockImplementation(() => Promise.reject(tooMany()));
    for (const attempt of [
      () => service.verifyEmail('new@example.com', '123456'),
      () => service.resetPassword('done@example.com', '123456', 'new-secret'),
    ]) {
      const error = await caught(attempt());
      expect(error.getStatus()).toBe(429);
      expect(error.getResponse()).toMatchObject({ retryAfterSeconds: 30 });
    }
    expect(users).toEqual(before);
    expect(sessions.start).not.toHaveBeenCalled();
  });

  describe('forgotPassword', () => {
    it('mails a reset code to a verified account', async () => {
      const user = await addUser('a@example.com', true);
      await service.forgotPassword('a@example.com');
      expect(codes.issue).toHaveBeenCalledWith(
        expect.objectContaining({ id: user.id, email: user.email }),
        EmailCodePurpose.RESET_PASSWORD,
      );
    });

    it('does nothing for an unknown or unverified email', async () => {
      await addUser('new@example.com', false);
      await service.forgotPassword('nobody@example.com');
      await service.forgotPassword('new@example.com');
      expect(codes.issue).not.toHaveBeenCalled();
    });

    it('answers the same when no code is sent (limit, mail down, account gone)', async () => {
      await addUser('a@example.com', true);
      for (const failure of [
        tooMany(),
        new ServiceUnavailableException(),
        new NotFoundException(),
      ]) {
        codes.issue.mockRejectedValueOnce(failure);
        await expect(
          service.forgotPassword('a@example.com'),
        ).resolves.toBeUndefined();
      }
      // The failed mail is worth a line, without the address
      expect(logged.flatMap((spy) => spy.mock.calls as unknown[])).toHaveLength(
        1,
      );
      expect(output()).toContain('Password reset code not sent');
      expect(output()).not.toContain('@');
    });

    it('passes on errors that are not HTTP answers', async () => {
      await addUser('a@example.com', true);
      codes.issue.mockRejectedValueOnce(new Error('db down'));
      await expect(service.forgotPassword('a@example.com')).rejects.toThrow(
        'db down',
      );
    });
  });

  describe('resetPassword', () => {
    it('sets the new password and raises tokenVersion on the right code', async () => {
      const user = await addUser('a@example.com', true);
      await service.resetPassword('a@example.com', '123456', 'new-secret');
      expect(codes.verify).toHaveBeenCalledWith(
        user.id,
        EmailCodePurpose.RESET_PASSWORD,
        '123456',
      );
      const saved = users[0];
      expect(await bcrypt.compare('new-secret', saved.passwordHash)).toBe(true);
      expect(await bcrypt.compare('secret1', saved.passwordHash)).toBe(false);
      expect(bcrypt.getRounds(saved.passwordHash)).toBe(10);
      expect(saved.tokenVersion).toBe(4);
      expect(saved.emailVerifiedAt).toEqual(new Date('2026-01-01'));
    });

    it('raises tokenVersion from a locked re-read of the account', async () => {
      const user = await addUser('a@example.com', true);
      // Another reset lands while the code is being checked
      codes.verify.mockImplementationOnce(() => {
        users = users.map((u) =>
          u.id === user.id ? { ...u, tokenVersion: 7 } : u,
        );
        return Promise.resolve();
      });
      await service.resetPassword('a@example.com', '123456', 'new-secret');
      expect(users[0].tokenVersion).toBe(8);
      expect(locks).toEqual([{ mode: 'pessimistic_write' }]);
    });

    it('marks an unverified email verified', async () => {
      await addUser('a@example.com', false);
      await service.resetPassword('a@example.com', '123456', 'new-secret');
      expect(users[0].emailVerifiedAt).toBeInstanceOf(Date);
    });

    it('passes on a wrong or spent code and changes nothing', async () => {
      const user = await addUser('a@example.com', true);
      const before = { ...user };
      codes.verify.mockRejectedValueOnce(
        new BadRequestException({ attemptsLeft: 2 }),
      );
      const wrong = await caught(
        service.resetPassword('a@example.com', '1', 'new-secret'),
      );
      expect(wrong.getResponse()).toMatchObject({ attemptsLeft: 2 });

      codes.verify.mockRejectedValueOnce(new ConflictException());
      const spent = await caught(
        service.resetPassword('a@example.com', '1', 'new-secret'),
      );
      expect(spent).toBeInstanceOf(ConflictException);
      expect(users[0]).toEqual(before);
      expect(repo.update).not.toHaveBeenCalled();
    });

    it('answers an unknown email like a first wrong code', async () => {
      const error = await caught(
        service.resetPassword('nobody@example.com', '123456', 'new-secret'),
      );
      expect(error).toBeInstanceOf(BadRequestException);
      expect(error.getResponse()).toEqual({
        statusCode: 400,
        message: 'Wrong code',
        attemptsLeft: 4,
      });
      expect(codes.verify).not.toHaveBeenCalled();
    });
  });

  describe('changePassword', () => {
    const change = (current: string) =>
      service.changePassword('id-a@example.com', current, 'Another-2');

    it('stores the new hash, raises tokenVersion and starts a new session', async () => {
      const user = await addUser('a@example.com', true);
      user.failedPasswordAttempts = 3;
      expect(await change('secret1')).toEqual({
        access_token: `jwt-${user.id}`,
        refresh_token: `refresh-${user.id}`,
        user: { id: user.id, email: user.email },
      });

      const [saved] = users;
      expect(await bcrypt.compare('Another-2', saved.passwordHash)).toBe(true);
      expect(bcrypt.getRounds(saved.passwordHash)).toBe(10);
      expect(saved).toMatchObject({
        tokenVersion: 4,
        failedPasswordAttempts: 0,
        passwordLockedUntil: null,
      });
      expect(locks).toEqual([{ mode: 'pessimistic_write' }]);
      // Both tokens carry the raised version
      expect(sign).toHaveBeenCalledWith(expect.objectContaining({ ver: 4 }));
      expect(sessions.start).toHaveBeenCalledWith(
        expect.objectContaining({ id: user.id, tokenVersion: 4 }),
        // In the transaction that changes the password
        manager,
      );
    });

    it('counts a wrong current password with those at login and changes nothing else', async () => {
      const user = await addUser('a@example.com', true);
      const before = { ...user };
      await caught(service.login({ email: user.email, password: 'wrong' }));
      const error = await caught(change('wrong'));
      expect(error).toBeInstanceOf(ForbiddenException);
      expect(error.getResponse()).toEqual({
        statusCode: 403,
        code: 'WRONG_PASSWORD',
        message: 'Current password is incorrect',
        attemptsLeft: 3,
      });
      expect(users[0]).toEqual({ ...before, failedPasswordAttempts: 2 });
      expect(sessions.start).not.toHaveBeenCalled();
    });

    it('locks at the 5th wrong one, for the right password and login too', async () => {
      const user = await addUser('a@example.com', true);
      user.failedPasswordAttempts = 4;
      expect((await caught(change('wrong'))).getStatus()).toBe(429);
      const locked = await caught(change('secret1'));
      expect(locked.getResponse()).toMatchObject({ statusCode: 429 });
      const atLogin = await caught(
        service.login({ email: user.email, password: 'secret1' }),
      );
      expect(atLogin.getStatus()).toBe(429);
      expect(users[0].tokenVersion).toBe(3);
    });

    it('answers 401 when the account is gone', async () => {
      expect(await caught(change('secret1'))).toBeInstanceOf(
        UnauthorizedException,
      );
    });
  });

  describe('refresh', () => {
    it('signs an access token for the user of the rotated session', async () => {
      const user = await addUser('a@example.com', true);
      sessions.refresh.mockResolvedValueOnce({ user, refreshToken: 'next' });
      expect(await service.refresh('presented')).toEqual({
        access_token: `jwt-${user.id}`,
        refresh_token: 'next',
      });
      expect(sessions.refresh).toHaveBeenCalledWith('presented');
    });

    it('passes on a 401 for an ended session', async () => {
      sessions.refresh.mockRejectedValueOnce(new UnauthorizedException());
      const error = await caught(service.refresh('presented'));
      expect(error).toBeInstanceOf(UnauthorizedException);
    });
  });

  describe('logout', () => {
    it('revokes the session of the token', async () => {
      await service.logout('presented');
      expect(sessions.revoke).toHaveBeenCalledWith('presented');
    });
  });
});
