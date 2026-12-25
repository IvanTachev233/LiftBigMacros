import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { EntityManager, IsNull, LessThanOrEqual, Repository } from 'typeorm';
import { EmailCodePurpose } from '../email-codes/email-code.entity';
import {
  EmailCodeService,
  MAX_CODE_ATTEMPTS,
} from '../email-codes/email-code.service';
import { AuthSessionService, SignableUser } from './auth-session.service';
import { AuthUser, JwtPayload } from './auth-user.interface';
import { LoginDto, RegisterDto } from './dto/auth.dto';
import { LOGIN_LOCK_MINUTES, MAX_LOGIN_ATTEMPTS } from './password-limits';
import { tooManyRequests } from './too-many-requests';
import { hasExpired, unconfirmedCutoff } from './unconfirmed-accounts';
import { User } from './user.entity';

// What refreshing returns
export interface TokenPair {
  access_token: string;
  refresh_token: string;
}

// What signing in returns
export interface SignedIn extends TokenPair {
  user: AuthUser;
}

type PasswordCheck =
  | { unknown: true }
  | { attemptsLeft: number }
  | { lockedSeconds: number }
  | { user: User };

// The hash of a random value nobody kept, at the cost genSalt() uses. A login
// with an unknown email is checked against it, so that it takes as long as a
// wrong password (confirmed by Ivan, 2026-12-24)
const UNMATCHED_HASH =
  '$2b$10$7.H4Xf/FgbBkg6KCOBGFYeXfSxPVjA9QRNmUMn.nu2Vh1CgMSmMue';

// The answer to a code for an unknown email, or to a confirmation code for a
// verified one: that of a first wrong code. It hides little: this answer never
// changes, while an account that can use a code counts down to a 409, or
// answers 409 at once when it has no valid code.
function wrongCode(): BadRequestException {
  return new BadRequestException({
    statusCode: HttpStatus.BAD_REQUEST,
    message: 'Wrong code',
    attemptsLeft: MAX_CODE_ATTEMPTS - 1,
  });
}

// Addresses reach this service in the form normalizeEmail gives them. An
// account not confirmed within 24 hours gets the answers of an unknown email.
@Injectable()
export class AuthService implements OnApplicationBootstrap {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectRepository(User)
    private usersRepository: Repository<User>,
    private jwtService: JwtService,
    private emailCodes: EmailCodeService,
    private sessions: AuthSessionService,
  ) {}

  // With registration switched off, only a start removes expired accounts. A
  // failure doesn't stop the API: they already count as unknown.
  async onApplicationBootstrap(): Promise<void> {
    try {
      await this.removeExpired();
    } catch {
      // Not the error itself: a database message can hold values
      this.logger.error('Expired accounts not removed');
    }
  }

  /** An access token carrying the user's current token version */
  signToken(user: SignableUser): string {
    const payload: JwtPayload = {
      email: user.email,
      sub: user.id,
      ver: user.tokenVersion,
    };
    return this.jwtService.sign(payload);
  }

  /** The user with an access and a refresh token for a new device session */
  async signIn(user: SignableUser): Promise<SignedIn> {
    return this.signedIn(user, await this.sessions.start(user));
  }

  private signedIn(user: SignableUser, refreshToken: string): SignedIn {
    return {
      access_token: this.signToken(user),
      refresh_token: refreshToken,
      user: { id: user.id, email: user.email },
    };
  }

  /**
   * Rotates the session holding the refresh token and signs a new access
   * token from the current user row; 401 when the session has ended (see
   * AuthSessionService.refresh).
   */
  async refresh(refreshToken: string): Promise<TokenPair> {
    const { user, refreshToken: next } =
      await this.sessions.refresh(refreshToken);
    return { access_token: this.signToken(user), refresh_token: next };
  }

  /** Ends the session holding the refresh token; unknown tokens are ignored */
  logout(refreshToken: string): Promise<void> {
    return this.sessions.revoke(refreshToken);
  }

  /**
   * Creates the account unverified and mails it a VERIFY_EMAIL code; the
   * tokens come from verifyEmail. When the mail cannot be sent the account is
   * removed again, so signing up can simply be retried; one confirmed
   * meanwhile, with a code from a resend, stays. Expired accounts are
   * removed first, so their addresses are free.
   */
  async register({
    email,
    password,
  }: RegisterDto): Promise<{ verificationRequired: true; email: string }> {
    await this.removeExpired();
    const passwordHash = await bcrypt.hash(password, await bcrypt.genSalt());
    const user = this.usersRepository.create({
      email,
      passwordHash,
      // By the clock the cutoff is read from, not the database's
      createdAt: new Date(Date.now()),
    });

    try {
      await this.usersRepository.save(user);
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        throw new ConflictException('Email already exists');
      }
      throw error;
    }

    try {
      await this.emailCodes.issue(user, EmailCodePurpose.VERIFY_EMAIL);
    } catch (error) {
      await this.usersRepository.delete({
        id: user.id,
        emailVerifiedAt: IsNull(),
      });
      throw error;
    }
    return { verificationRequired: true, email: user.email };
  }

  /**
   * Checks the mailed code, marks the email verified and signs in. Errors
   * come from EmailCodeService.verify (400 attemptsLeft, 409, 429); an unknown
   * or already verified email gets the same 400 as a first wrong code.
   */
  async verifyEmail(email: string, code: string): Promise<SignedIn> {
    const user = await this.findForSignIn(email);
    if (!user || user.emailVerifiedAt) throw wrongCode();
    await this.emailCodes.verify(user.id, EmailCodePurpose.VERIFY_EMAIL, code);
    const { affected } = await this.usersRepository.update(user.id, {
      emailVerifiedAt: new Date(),
    });
    // Expired and removed since the code was checked
    if (!affected) throw wrongCode();
    return this.signIn(user);
  }

  /**
   * Mails a new code to an unverified account. Unknown and verified emails
   * get the same silent success; the request limits (429) still apply.
   */
  async resendVerification(email: string): Promise<void> {
    const user = await this.findForSignIn(email);
    if (!user || user.emailVerifiedAt) return;
    try {
      await this.emailCodes.issue(user, EmailCodePurpose.VERIFY_EMAIL);
    } catch (error) {
      if (error instanceof NotFoundException) return;
      throw error;
    }
  }

  /**
   * Mails a password reset code to a verified account. Every email gets the
   * same silent success, also when no code is sent (unknown or unverified
   * account, request limit, mail failure). The answer doesn't show whether an
   * account exists, but its time can: only a verified account waits for the
   * code to be stored and mailed.
   */
  async forgotPassword(email: string): Promise<void> {
    const user = await this.findForSignIn(email);
    if (!user?.emailVerifiedAt) return;
    try {
      await this.emailCodes.issue(user, EmailCodePurpose.RESET_PASSWORD);
    } catch (error) {
      if (!(error instanceof HttpException)) throw error;
      if (error instanceof ServiceUnavailableException) {
        this.logger.warn('Password reset code not sent');
      }
    }
  }

  /**
   * Sets a new password with the mailed reset code: raises tokenVersion (every
   * earlier token and session stops working), marks the email verified and
   * lifts a login lock. Code errors come from EmailCodeService.verify (400
   * attemptsLeft, 409, 429); an unknown email gets the same 400 as a first
   * wrong code.
   */
  async resetPassword(
    email: string,
    code: string,
    newPassword: string,
  ): Promise<void> {
    const user = await this.findForSignIn(email);
    if (!user) throw wrongCode();
    await this.emailCodes.verify(
      user.id,
      EmailCodePurpose.RESET_PASSWORD,
      code,
    );
    const passwordHash = await bcrypt.hash(newPassword, await bcrypt.genSalt());
    await this.usersRepository.manager.transaction(async (manager) => {
      // Re-read under a lock so a concurrent version raise isn't lost
      const row = await manager.findOne(User, {
        where: { id: user.id },
        select: { id: true, tokenVersion: true, emailVerifiedAt: true },
        lock: { mode: 'pessimistic_write' },
      });
      if (!row) return;
      await manager.update(User, user.id, {
        passwordHash,
        tokenVersion: row.tokenVersion + 1,
        emailVerifiedAt: row.emailVerifiedAt ?? new Date(),
        failedPasswordAttempts: 0,
        passwordLockedUntil: null,
      });
    });
  }

  /**
   * Signs in with the password. An unknown email, a wrong password and one
   * over bcrypt's 72 bytes get the same 401; the right password of an
   * unverified account gets a 403 EMAIL_NOT_VERIFIED and a new code by mail.
   * The 5th wrong password in a row locks the account's login for 15 minutes
   * (confirmed by Ivan, 2026-12-24): a 429 with retryAfterSeconds, for the right
   * password too. An unknown email never gets that 429, so the 429 shows that
   * an account exists.
   */
  async login({ email, password }: LoginDto): Promise<SignedIn> {
    const outcome = await this.usersRepository.manager.transaction((manager) =>
      this.checkPassword(manager, { email }, password),
    );
    if ('lockedSeconds' in outcome) {
      throw tooManyRequests('Too many wrong passwords', outcome.lockedSeconds);
    }
    if ('unknown' in outcome) await bcrypt.compare(password, UNMATCHED_HASH);
    if (!('user' in outcome)) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const { user } = outcome;
    if (!user.emailVerifiedAt) {
      // Outside the transaction above: issue locks the same row in its own
      // A code that can't be sent now (limit, mail down) can be resent later
      await this.emailCodes
        .issue(user, EmailCodePurpose.VERIFY_EMAIL)
        .catch((error: unknown) => {
          if (!(error instanceof HttpException)) throw error;
        });
      throw new ForbiddenException({
        statusCode: HttpStatus.FORBIDDEN,
        code: 'EMAIL_NOT_VERIFIED',
        message: 'Confirm your email to log in.',
        email: user.email,
      });
    }
    return this.signIn(user);
  }

  /**
   * Changes the password of a signed-in user who knows the current one. It
   * raises tokenVersion, which ends every token and session, and returns the
   * tokens of a new session for this device to go on with, all or nothing: if
   * that session can't start, the old password stays. A wrong current
   * password gets a 403 with the tries left, not the 401 of an ended token.
   * It counts together with the wrong passwords at login, so the 5th in a row
   * gets login's 429 and locks both (confirmed by Ivan, 2026-12-24).
   */
  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<SignedIn> {
    const outcome = await this.usersRepository.manager.transaction(
      async (manager) => {
        const check = await this.checkPassword(
          manager,
          { id: userId },
          currentPassword,
        );
        if (!('user' in check)) return check;
        const passwordHash = await bcrypt.hash(
          newPassword,
          await bcrypt.genSalt(),
        );
        const tokenVersion = check.user.tokenVersion + 1;
        // checkPassword has cleared the failed count and the lock
        await manager.update(User, userId, { passwordHash, tokenVersion });
        const user = { ...check.user, tokenVersion };
        return this.signedIn(user, await this.sessions.start(user, manager));
      },
    );
    if ('lockedSeconds' in outcome) {
      throw tooManyRequests('Too many wrong passwords', outcome.lockedSeconds);
    }
    if ('attemptsLeft' in outcome) {
      throw new ForbiddenException({
        statusCode: HttpStatus.FORBIDDEN,
        code: 'WRONG_PASSWORD',
        message: 'Current password is incorrect',
        attemptsLeft: outcome.attemptsLeft,
      });
    }
    // Removed since the token was checked
    if ('unknown' in outcome) throw new UnauthorizedException();
    return outcome;
  }

  /**
   * Locks the user's row and compares the password, so that parallel guesses
   * are counted one by one. The count is written in the caller's transaction:
   * a failed check is returned, because throwing would undo it.
   */
  private async checkPassword(
    manager: EntityManager,
    account: { email: string } | { id: string },
    password: string,
  ): Promise<PasswordCheck> {
    const user = await manager.findOne(User, {
      where: account,
      select: {
        id: true,
        email: true,
        passwordHash: true,
        tokenVersion: true,
        emailVerifiedAt: true,
        failedPasswordAttempts: true,
        passwordLockedUntil: true,
        createdAt: true,
      },
      lock: { mode: 'pessimistic_write' },
    });
    // Before the login lock is checked: its 429 would show the account is there
    if (!user || hasExpired(user)) return { unknown: true };

    const now = Date.now();
    const lockedUntil = user.passwordLockedUntil?.getTime() ?? 0;
    if (lockedUntil > now) {
      return { lockedSeconds: Math.ceil((lockedUntil - now) / 1000) };
    }

    const matches = await bcrypt.compare(password, user.passwordHash);
    // bcrypt ignores what follows 72 bytes, so a longer password can match
    if (matches && !bcrypt.truncates(password)) {
      if (user.failedPasswordAttempts > 0 || user.passwordLockedUntil) {
        await manager.update(User, user.id, {
          failedPasswordAttempts: 0,
          passwordLockedUntil: null,
        });
      }
      return { user };
    }

    const attempts = user.failedPasswordAttempts + 1;
    if (attempts >= MAX_LOGIN_ATTEMPTS) {
      const lockMs = LOGIN_LOCK_MINUTES * 60_000;
      // The count goes back to 0, so the lock's end starts a fresh one
      await manager.update(User, user.id, {
        failedPasswordAttempts: 0,
        passwordLockedUntil: new Date(now + lockMs),
      });
      return { lockedSeconds: lockMs / 1000 };
    }
    await manager.update(User, user.id, {
      failedPasswordAttempts: attempts,
      passwordLockedUntil: null,
    });
    return { attemptsLeft: MAX_LOGIN_ATTEMPTS - attempts };
  }

  // The user with the columns needed to sign a token; null when expired
  private async findForSignIn(email: string): Promise<User | null> {
    const user = await this.usersRepository
      .createQueryBuilder('user')
      .addSelect(['user.tokenVersion', 'user.createdAt'])
      .where('user.email = :email', { email })
      .getOne();
    return user && !hasExpired(user) ? user : null;
  }

  // Every expired account, with its codes (ON DELETE CASCADE). One statement:
  // Postgres checks the condition again on a row it had to wait for, so an
  // account confirmed at the same moment stays.
  private async removeExpired(): Promise<void> {
    await this.usersRepository.delete({
      emailVerifiedAt: IsNull(),
      createdAt: LessThanOrEqual(unconfirmedCutoff()),
    });
  }
}
