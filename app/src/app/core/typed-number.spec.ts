import { typedNumber } from './typed-number';

describe('typedNumber', () => {
  const limits = { places: 1, min: 0.1, max: 5000 };

  for (const [text, value] of [
    ['12', 12],
    ['12.5', 12.5],
    ['12,5', 12.5],
    [' 12.5 ', 12.5],
    ['012', 12],
    ['.5', 0.5],
    ['5.', 5],
    ['0.1', 0.1],
    ['5000', 5000],
  ] as const) {
    it(`reads "${text}" as ${value}`, () => expect(typedNumber(text, limits)).toBe(value));
  }

  for (const [text, reason] of [
    ['', 'empty'],
    ['  ', 'empty'],
    ['12abc', 'not-a-number'],
    ['abc', 'not-a-number'],
    ['1e3', 'not-a-number'],
    ['-5', 'not-a-number'],
    ['+5', 'not-a-number'],
    ['0x10', 'not-a-number'],
    ['1 000', 'not-a-number'],
    ['1.2.3', 'not-a-number'],
    ['1,000.5', 'not-a-number'],
    ['.', 'not-a-number'],
    ['Infinity', 'not-a-number'],
    ['12.55', 'too-many-decimals'],
    // Meant as a thousand, so not to be read as 1
    ['1,000', 'too-many-decimals'],
    ['0', 'below-min'],
    ['0.0', 'below-min'],
    ['5000.1', 'above-max'],
    ['9'.repeat(400), 'above-max'],
  ] as const) {
    it(`refuses "${text.slice(0, 20)}": ${reason}`, () => expect(typedNumber(text, limits)).toBe(reason));
  }

  it('takes as many decimal places as the field does', () => {
    expect(typedNumber('1,25', { places: 2, min: 0.01, max: 100 })).toBe(1.25);
    expect(typedNumber('1.255', { places: 2, min: 0.01, max: 100 })).toBe('too-many-decimals');
  });

  it('takes 0 where the field does', () => {
    expect(typedNumber('0', { places: 1, min: 0, max: 100 })).toBe(0);
  });
});
