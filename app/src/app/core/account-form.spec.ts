import { HttpErrorResponse } from '@angular/common/http';
import {
  PASSWORD_RULE,
  PasswordPart,
  fieldError,
  isPasswordTooLong,
  isPasswordValid,
  missingPasswordParts,
  passwordHint,
} from './account-form';

// The API applies the same rule: this table is also in its
// password-rule.spec.ts, and a case changed here is changed there
const CASES: [string, PasswordPart[]][] = [
  ['Secret-1', []],
  ['Secre-1', ['length']],
  ['secret-1', ['uppercase']],
  ['SECRET-1', ['lowercase']],
  ['Secret--', ['digit']],
  ['Secret12', ['other']],
  ['', ['length', 'uppercase', 'lowercase', 'digit', 'other']],
  ['secret', ['length', 'uppercase', 'digit', 'other']],
  // A space is one other character
  ['Secret 1', []],
  [' '.repeat(8), ['uppercase', 'lowercase', 'digit']],
  // Letters and digits of any script, and scripts without upper and lower case
  ['Тайна-12', []],
  ['Secret-١', []],
  ['密码密码密码-1', ['uppercase', 'lowercase']],
  // An accent is part of its letter, typed as one character or as two
  ['\u00c5ngstrom1', ['other']],
  ['A\u030angstrom1', ['other']],
  // An emoji is one character, though JavaScript counts two
  ['Secret1😀', []],
  ['Abc1😀😀😀', ['length']],
];

describe('a password being chosen', () => {
  for (const [password, missing] of CASES) {
    it(`${JSON.stringify(password)} lacks ${missing.join(', ') || 'nothing'}`, () => {
      expect(missingPasswordParts(password)).toEqual(missing);
      expect(isPasswordValid(password)).toBe(missing.length === 0);
    });
  }

  it('has at most the 72 bytes the API reads', () => {
    for (const [password, tooLong] of [
      ['Secret-1' + 'a'.repeat(64), false],
      ['Secret-1' + 'a'.repeat(65), true],
      // Two bytes each
      ['Secret-1' + 'ж'.repeat(32), false],
      ['Secret-1' + 'ж'.repeat(33), true],
    ] as const) {
      expect(isPasswordTooLong(password)).toBe(tooLong);
      expect(isPasswordValid(password)).toBe(!tooLong);
    }
  });
});

describe('passwordHint', () => {
  it('states the rule until something is typed', () => {
    expect(PASSWORD_RULE).toBe(
      'At least 8 characters, with an uppercase letter, a lowercase letter, a digit and a symbol or a space.',
    );
    expect(passwordHint('')).toBe(PASSWORD_RULE);
  });

  for (const [password, hint] of [
    ['Secre-1', 'Your password still needs at least 8 characters in total.'],
    ['secret-1', 'Your password still needs an uppercase letter.'],
    ['SECRET-1', 'Your password still needs a lowercase letter.'],
    ['Secret--', 'Your password still needs a digit.'],
    ['Secret12', 'Your password still needs a symbol or a space.'],
    ['secret--', 'Your password still needs an uppercase letter and a digit.'],
    [
      's',
      'Your password still needs at least 8 characters in total, an uppercase letter, a digit and a symbol or a space.',
    ],
  ]) {
    it(`names what ${password} still needs`, () => {
      expect(passwordHint(password)).toBe(hint);
    });
  }

  it('says when a password has it all', () => {
    expect(passwordHint('Secret-1')).toBe('Your password has all it needs.');
  });

  it('says nothing about one that is too long', () => {
    // Lacks parts too, but "still needs" would ask for more
    expect(passwordHint('a'.repeat(73))).toBe('');
  });
});

describe('fieldError', () => {
  const refused = (message: unknown, status = 400) => fieldError(new HttpErrorResponse({ status, error: { message } }));

  it('states the whole rule when the API refuses a new password', () => {
    for (const field of ['password', 'newPassword']) {
      expect(refused([`${field} must contain a digit`, `${field} must contain an uppercase letter`])).toBe(
        'Use a password of 8 to 72 characters, with an uppercase letter, a lowercase letter, a digit and a symbol or a space.',
      );
    }
  });

  it('names the email first', () => {
    expect(refused(['email must be an email', 'password must contain a digit'])).toBe('Enter a valid email address.');
  });

  it('leaves every other answer to its caller', () => {
    expect(refused(['code should not be empty'])).toBeNull();
    expect(refused('Wrong code')).toBeNull();
    expect(refused(['password must contain a digit'], 500)).toBeNull();
    expect(fieldError(new HttpErrorResponse({ status: 400, error: null }))).toBeNull();
  });
});
