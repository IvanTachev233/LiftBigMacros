import { HttpErrorResponse } from '@angular/common/http';
import { emailCodeError, retryAfter, waitLabel } from './email-code';

const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_BYTES = 72;

export const isEmail = (text: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text.trim());

/** Over 72 bytes the API refuses a password, as its hash would ignore the rest */
export const isPasswordTooLong = (password: string) =>
  new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES;

// What a password being chosen must have (Ivan, 2026-12-24), as the API checks
// it in its password-rule.ts. Letters and digits are those of any script, a
// character is a code point, and "other" is all else, a space included; an
// accent typed on its own belongs to its letter (confirmed by Ivan, 2026-12-24)
const PASSWORD_PARTS = {
  length: (text: string) => [...text].length >= MIN_PASSWORD_LENGTH,
  uppercase: (text: string) => /\p{Lu}/u.test(text),
  lowercase: (text: string) => /\p{Ll}/u.test(text),
  digit: (text: string) => /\p{Nd}/u.test(text),
  other: (text: string) => /[^\p{L}\p{M}\p{Nd}]/u.test(text),
};

export type PasswordPart = keyof typeof PASSWORD_PARTS;

export const missingPasswordParts = (password: string): PasswordPart[] =>
  (Object.keys(PASSWORD_PARTS) as PasswordPart[]).filter((part) => !PASSWORD_PARTS[part](password));

export const isPasswordValid = (password: string) =>
  missingPasswordParts(password).length === 0 && !isPasswordTooLong(password);

// (wording here and below: confirmed by Ivan, 2026-12-24)
const PART_NAMES: Record<PasswordPart, string> = {
  length: `at least ${MIN_PASSWORD_LENGTH} characters in total`,
  uppercase: 'an uppercase letter',
  lowercase: 'a lowercase letter',
  digit: 'a digit',
  other: 'a symbol or a space',
};

const listParts = (parts: PasswordPart[]) => {
  const names = parts.map((part) => PART_NAMES[part]);
  const last = names.pop();
  return names.length ? `${names.join(', ')} and ${last}` : `${last}`;
};

const KINDS = listParts(['uppercase', 'lowercase', 'digit', 'other']);

export const PASSWORD_RULE = `At least ${MIN_PASSWORD_LENGTH} characters, with ${KINDS}.`;

/**
 * The line under the field for a new password: the rule, then what the typed
 * one still lacks, then that it has it all. Empty for one that is too long,
 * which has its own message.
 */
export function passwordHint(password: string): string {
  if (!password) return PASSWORD_RULE;
  if (isPasswordTooLong(password)) return '';
  const missing = missingPasswordParts(password);
  if (!missing.length) return 'Your password has all it needs.';
  return `Your password still needs ${listParts(missing)}.`;
}

/**
 * The message for a form the API refused by one of its fields, or null. Its
 * validation messages each start with the field's name.
 */
export function fieldError(err: HttpErrorResponse): string | null {
  const message = (err.error as { message?: unknown } | null)?.message;
  if (err.status !== 400 || !Array.isArray(message)) return null;
  const fields = message.map((m) => String(m).split(' ')[0]);
  if (fields.includes('email')) return 'Enter a valid email address.';
  if (fields.includes('password') || fields.includes('newPassword')) {
    return `Use a password of ${MIN_PASSWORD_LENGTH} to ${MAX_PASSWORD_BYTES} characters, with ${KINDS}.`;
  }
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
