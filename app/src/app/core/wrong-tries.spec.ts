import { HttpErrorResponse } from '@angular/common/http';
import { longWaitLabel, wrongTriesError } from './wrong-tries';

describe('longWaitLabel', () => {
  for (const [seconds, label] of [
    [45, '45 s'],
    [60, '60 s'],
    [61, '2 min'],
    [900, '15 min'],
    [59 * 60, '59 min'],
    // Rounded up to whole minutes first, so never "60 min" or "1 h 60 min"
    [59 * 60 + 1, '1 h'],
    [3600, '1 h'],
    [3601, '1 h 1 min'],
    [2 * 3600 - 1, '2 h'],
    [5 * 3600 + 10 * 60, '5 h 10 min'],
    [24 * 3600, '24 h'],
  ] as const) {
    it(`says "${label}" for ${seconds} s`, () => {
      expect(longWaitLabel(seconds)).toBe(label);
    });
  }
});

describe('wrongTriesError', () => {
  const refusal = (error: unknown, status = 429) => new HttpErrorResponse({ status, error });

  it('names what was wrong too often, and when to try again', () => {
    expect(
      wrongTriesError(refusal({ message: 'Too many wrong passwords. Try again in 840 s.', retryAfterSeconds: 840 })),
    ).toBe('Too many wrong passwords. Try again in 14 min.');
    expect(
      wrongTriesError(refusal({ message: 'Too many wrong codes. Try again in 18600 s.', retryAfterSeconds: 18_600 })),
    ).toBe('Too many wrong codes. Try again in 5 h 10 min.');
  });

  // The usual 60 s would be a guess, and far too short
  it('names no time when the API gives none it can use', () => {
    for (const retryAfterSeconds of [undefined, null, 0, -5, '900']) {
      expect(wrongTriesError(refusal({ message: 'Too many wrong codes.', retryAfterSeconds }))).toBe(
        'Too many wrong codes. Try again later.',
      );
    }
  });

  it('leaves every other answer to the usual messages', () => {
    for (const err of [
      refusal({ message: 'Too many codes requested. Try again in 40 s.', retryAfterSeconds: 40 }),
      refusal({ retryAfterSeconds: 40 }),
      refusal({ message: ['Too many wrong codes'] }),
      refusal('Too Many Requests'),
      refusal(null),
      refusal({ message: 'Too many wrong codes. Try again in 40 s.' }, 400),
    ]) {
      expect(wrongTriesError(err)).toBeNull();
    }
  });
});
