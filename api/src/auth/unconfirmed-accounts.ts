import { User } from './user.entity';

// How long an account can stay unconfirmed. After that it is treated as if it
// didn't exist, and removed (Ivan, 2026-12-24)
export const UNCONFIRMED_ACCOUNT_HOURS = 24;

// Unconfirmed accounts created at or before this time have expired
export function unconfirmedCutoff(): Date {
  return new Date(Date.now() - UNCONFIRMED_ACCOUNT_HOURS * 60 * 60_000);
}

export function hasExpired(
  user: Pick<User, 'emailVerifiedAt' | 'createdAt'>,
): boolean {
  return !user.emailVerifiedAt && user.createdAt <= unconfirmedCutoff();
}
