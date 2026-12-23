import {
  BadRequestException,
  ConflictException,
  HttpStatus,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createHmac,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import {
  DataSource,
  EntityManager,
  IsNull,
  LessThanOrEqual,
  MoreThan,
  Not,
} from 'typeorm';
import { jwtSecret } from '../auth/jwt-secret';
import { tooManyRequests } from '../auth/too-many-requests';
import { User } from '../auth/user.entity';
import { MailService } from '../mail/mail.service';
import { emailCodeMail } from './email-code-mail';
import { EmailCode, EmailCodePurpose } from './email-code.entity';

export const CODE_VALID_MINUTES = 15;
export const MAX_CODE_ATTEMPTS = 5;
export const CODE_COOLDOWN_SECONDS = 60;
export const MAX_CODES_PER_HOUR = 5;
// Wrong entries across an account's codes for one purpose, counted over the
// codes of the last 24 hours (draft — Ivan to confirm)
export const MAX_WRONG_CODES_PER_DAY = 15;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

type IssueOutcome =
  | { missing: true }
  | { cappedSeconds: number }
  | { retryAfterSeconds: number }
  | { id: string; code: string; expiresAt: Date };

type VerifyOutcome =
  | { ok: true }
  | { gone: true }
  | { attemptsLeft: number }
  | { cappedSeconds: number };

@Injectable()
export class EmailCodeService {
  private readonly secret: string;

  constructor(
    private readonly dataSource: DataSource,
    private readonly mail: MailService,
    config: ConfigService,
  ) {
    this.secret = jwtSecret(config);
  }

  /**
   * Mails the user a new code for this purpose, replacing any earlier one.
   * At most one request per 60 s and 5 per hour per user and purpose (429
   * with retryAfterSeconds). After too many wrong entries (see verify) no code
   * is mailed either; that limit is checked before the other two, so its 429
   * is the one answered (draft — Ivan to confirm). An account that no longer
   * exists is a 404.
   *
   * The code can be entered only once its mail was sent; until then the
   * previous one stays valid. A failed send is a 503 and stores nothing, so
   * it can be retried at once. When the process stops before the send, the
   * unsent row is never accepted; it counts for the 60 s, not for the 5 per
   * hour (draft — Ivan to confirm).
   */
  async issue(
    user: Pick<User, 'id' | 'email'>,
    purpose: EmailCodePurpose,
  ): Promise<{ expiresAt: Date }> {
    const outcome = await this.dataSource.transaction(
      async (manager): Promise<IssueOutcome> => {
        if (!(await this.lockUser(manager, user.id))) {
          return { missing: true };
        }

        const now = Date.now();
        // Kept for a day because their wrong entries count that long
        await manager.delete(EmailCode, {
          userId: user.id,
          purpose,
          createdAt: LessThanOrEqual(new Date(now - DAY_MS)),
        });
        const today = await this.lastDay(manager, user.id, purpose, now);
        const cappedSeconds = this.cappedSeconds(today, now);
        if (cappedSeconds > 0) return { cappedSeconds };

        const retryAfterSeconds = this.retryAfterSeconds(today, now);
        if (retryAfterSeconds > 0) return { retryAfterSeconds };

        const id = randomUUID();
        const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
        const expiresAt = new Date(now + CODE_VALID_MINUTES * 60_000);
        await manager.insert(EmailCode, {
          id,
          userId: user.id,
          purpose,
          codeHash: this.hash(user.id, purpose, code),
          expiresAt,
          createdAt: new Date(now),
        });
        return { id, code, expiresAt };
      },
    );

    if ('missing' in outcome) {
      throw new NotFoundException('Account not found');
    }
    if ('cappedSeconds' in outcome) {
      throw tooManyRequests('Too many wrong codes', outcome.cappedSeconds);
    }
    if ('retryAfterSeconds' in outcome) {
      throw tooManyRequests(
        'Too many codes requested',
        outcome.retryAfterSeconds,
      );
    }

    // Sent after the commit, so no lock is held during the provider call;
    // the committed row already holds off concurrent requests.
    try {
      await this.mail.send(
        emailCodeMail(user.email, purpose, outcome.code, CODE_VALID_MINUTES),
      );
    } catch {
      // Neither stored nor counted; no entry was made on it, so none is lost
      await this.dataSource.manager.delete(EmailCode, { id: outcome.id });
      throw new ServiceUnavailableException(
        'The email could not be sent. Try again later.',
      );
    }
    await this.dataSource.manager.update(EmailCode, outcome.id, {
      sentAt: new Date(Date.now()),
    });
    return { expiresAt: outcome.expiresAt };
  }

  /**
   * Resolves when the code matches the user's newest sent code for this
   * purpose, and uses it up. A wrong code is a 400 with attemptsLeft; the 5th
   * wrong entry, or a code that is used, expired or was never issued, is a 409
   * (a new code is needed). A code whose mail was not sent is neither checked
   * nor counted.
   *
   * After 15 wrong entries on the user's codes of the last 24 hours for this
   * purpose, every entry is a 429 with retryAfterSeconds and the code is not
   * looked at, even when it is right. Three rules (draft — Ivan to confirm):
   * attemptsLeft is never more than what is left of the 15, so the entry that
   * reaches the limit is a 409 like a 5th wrong one, and the next one gets the
   * 429; a right code doesn't reset the count; the limit ends when enough of
   * the counted codes are 24 hours old.
   */
  async verify(
    userId: string,
    purpose: EmailCodePurpose,
    code: string,
  ): Promise<void> {
    const outcome = await this.dataSource.transaction(
      async (manager): Promise<VerifyOutcome> => {
        // The user first, as in issue: entries on an older and a newer code
        // then wait for each other too, and the count can't pass the limit
        if (!(await this.lockUser(manager, userId))) return { gone: true };
        const row = await manager.findOne(EmailCode, {
          where: { userId, purpose, sentAt: Not(IsNull()) },
          order: { createdAt: 'DESC' },
          lock: { mode: 'pessimistic_write' },
        });
        const now = Date.now();
        const today = await this.lastDay(manager, userId, purpose, now);
        const cappedSeconds = this.cappedSeconds(today, now);
        if (cappedSeconds > 0) return { cappedSeconds };
        if (
          !row ||
          row.usedAt ||
          row.expiresAt.getTime() <= now ||
          row.attempts >= MAX_CODE_ATTEMPTS
        ) {
          return { gone: true };
        }

        if (this.matches(row.codeHash, userId, purpose, code)) {
          await manager.update(EmailCode, row.id, { usedAt: new Date(now) });
          return { ok: true };
        }

        const attempts = row.attempts + 1;
        await manager.update(EmailCode, row.id, { attempts });
        const attemptsLeft = Math.min(
          MAX_CODE_ATTEMPTS - attempts,
          MAX_WRONG_CODES_PER_DAY - (this.wrongEntries(today) + 1),
        );
        return attemptsLeft > 0 ? { attemptsLeft } : { gone: true };
      },
    );

    if ('cappedSeconds' in outcome) {
      throw tooManyRequests('Too many wrong codes', outcome.cappedSeconds);
    }
    if ('gone' in outcome) {
      throw new ConflictException({
        statusCode: HttpStatus.CONFLICT,
        message: 'This code is no longer valid. Request a new one.',
      });
    }
    if ('attemptsLeft' in outcome) {
      throw new BadRequestException({
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'Wrong code',
        attemptsLeft: outcome.attemptsLeft,
      });
    }
  }

  // Serialises everything done with this user's codes, across instances;
  // false when the account no longer exists
  private async lockUser(
    manager: EntityManager,
    userId: string,
  ): Promise<boolean> {
    const locked = await manager.findOne(User, {
      where: { id: userId },
      select: { id: true },
      lock: { mode: 'pessimistic_write' },
    });
    return locked !== null;
  }

  // The user's codes of the last 24 hours for this purpose, newest first
  private lastDay(
    manager: EntityManager,
    userId: string,
    purpose: EmailCodePurpose,
    now: number,
  ): Promise<EmailCode[]> {
    return manager.find(EmailCode, {
      where: { userId, purpose, createdAt: MoreThan(new Date(now - DAY_MS)) },
      order: { createdAt: 'DESC' },
    });
  }

  private wrongEntries(codes: EmailCode[]): number {
    return codes.reduce((sum, row) => sum + row.attempts, 0);
  }

  // Seconds until the wrong entries on these codes (newest first) are below
  // the limit again, as the oldest codes leave the 24 hours; 0 when they are
  private cappedSeconds(today: EmailCode[], now: number): number {
    let wrong = this.wrongEntries(today);
    let leavesAt = now;
    for (let i = today.length - 1; wrong >= MAX_WRONG_CODES_PER_DAY; i--) {
      wrong -= today[i].attempts;
      leavesAt = today[i].createdAt.getTime() + DAY_MS;
    }
    return Math.ceil((leavesAt - now) / 1000);
  }

  // Seconds until both the cooldown and the hourly limit allow a request;
  // today is newest first. The cooldown counts an unsent code too, because its
  // mail may be under way (the transport gives up well within the 60 s).
  private retryAfterSeconds(today: EmailCode[], now: number): number {
    let waitMs = 0;
    if (today.length > 0) {
      const sinceLast = now - today[0].createdAt.getTime();
      waitMs = Math.max(waitMs, CODE_COOLDOWN_SECONDS * 1000 - sinceLast);
    }
    const sent = today.filter(
      (row) => row.sentAt && row.createdAt.getTime() > now - HOUR_MS,
    );
    if (sent.length >= MAX_CODES_PER_HOUR) {
      const oldestCounted = sent[MAX_CODES_PER_HOUR - 1];
      waitMs = Math.max(
        waitMs,
        oldestCounted.createdAt.getTime() + HOUR_MS - now,
      );
    }
    return Math.ceil(waitMs / 1000);
  }

  // Keyed with the server secret: a leaked table alone can't be brute-forced
  private hash(userId: string, purpose: EmailCodePurpose, code: string) {
    return createHmac('sha256', this.secret)
      .update(`${userId}:${purpose}:${code}`)
      .digest('hex');
  }

  private matches(
    stored: string,
    userId: string,
    purpose: EmailCodePurpose,
    code: string,
  ): boolean {
    if (!/^\d{6}$/.test(code)) return false;
    const expected = Buffer.from(stored, 'hex');
    const actual = Buffer.from(this.hash(userId, purpose, code), 'hex');
    return (
      expected.length === actual.length && timingSafeEqual(expected, actual)
    );
  }
}
