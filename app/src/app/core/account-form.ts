import { HttpErrorResponse } from '@angular/common/http';
import { emailCodeError, retryAfter, waitLabel } from './email-code';

const MIN_PASSWORD_LENGTH = 6;
const MAX_PASSWORD_BYTES = 72;

export const isEmail = (text: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text.trim());

/** Over 72 bytes the API refuses a password, as its hash would ignore the rest */
export const isPasswordTooLong = (password: string) =>
  new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES;

export const isPasswordValid = (password: string) =>
  password.length >= MIN_PASSWORD_LENGTH && !isPasswordTooLong(password);

/**
 * The message for a form the API refused by one of its fields, or null. Its
 * validation messages each start with the field's name.
 * (wording here and below: draft — Ivan to confirm)
 */
export function fieldError(err: HttpErrorResponse): string | null {
  const message = (err.error as { message?: unknown } | null)?.message;
  if (err.status !== 400 || !Array.isArray(message)) return null;
  const fields = message.map((m) => String(m).split(' ')[0]);
  if (fields.includes('email')) return 'Enter a valid email address.';
  if (fields.includes('password') || fields.includes('newPassword')) return 'Use a password of 6 to 72 characters.';
  return null;
}

/** The message for a failed log-in or registration */
export function accountError(err: HttpErrorResponse): string {
  switch (err.status) {
    case 400:
      return fieldError(err) ?? 'Something went wrong. Please try again.';
    case 401:
      return 'Wrong email or password.';
    case 409:
      return 'This email already has an account. Log in instead.';
    // Not expected from these two endpoints; Login shows its lock with wrongTriesError
    case 429:
      return `Too many tries. Try again in ${waitLabel(retryAfter(err))}.`;
    default:
      return emailCodeError(err);
  }
}
