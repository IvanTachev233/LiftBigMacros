import { missingPasswordParts, type PasswordPart } from './password-rule';

// The app applies the same rule: this table is also in its
// account-form.spec.ts, and a case changed here is changed there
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

describe('missingPasswordParts', () => {
  it.each(CASES)('%j lacks %j', (password, missing) => {
    expect(missingPasswordParts(password)).toEqual(missing);
  });
});
