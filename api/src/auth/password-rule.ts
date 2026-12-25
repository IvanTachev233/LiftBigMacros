export const MIN_PASSWORD_LENGTH = 8;

// What a password being chosen must have (Ivan, 2026-12-24). The app checks the
// same rule in its account-form.ts. Letters and digits are those of any script,
// a character is a code point, and "other" is all else, a space included; an
// accent typed on its own belongs to its letter (confirmed by Ivan, 2026-12-24)
const PARTS = {
  length: (text: string) => [...text].length >= MIN_PASSWORD_LENGTH,
  uppercase: (text: string) => /\p{Lu}/u.test(text),
  lowercase: (text: string) => /\p{Ll}/u.test(text),
  digit: (text: string) => /\p{Nd}/u.test(text),
  other: (text: string) => /[^\p{L}\p{M}\p{Nd}]/u.test(text),
};

export type PasswordPart = keyof typeof PARTS;

export const PASSWORD_PARTS = Object.keys(PARTS) as PasswordPart[];

export const missingPasswordParts = (password: string): PasswordPart[] =>
  PASSWORD_PARTS.filter((part) => !PARTS[part](password));
