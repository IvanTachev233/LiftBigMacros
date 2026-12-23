import { addDays, daysBetween } from './day';

describe('addDays', () => {
  it.each([
    ['within a month', '2025-03-10', 5, '2025-03-15'],
    ['across a month end', '2025-04-30', 1, '2025-05-01'],
    ['across a year end', '2025-12-31', 1, '2026-01-01'],
    ['onto a leap day', '2024-02-28', 1, '2024-02-29'],
    ['past a leap day', '2024-02-29', 1, '2024-03-01'],
    ['past February in a common year', '2025-02-28', 1, '2025-03-01'],
    ['backwards across a year end', '2026-01-01', -1, '2025-12-31'],
    ['over both clock changes', '2025-03-01', 365, '2026-03-01'],
  ])('moves %s', (_case, date, days, expected) => {
    expect(addDays(date, days)).toBe(expected);
  });

  it('returns the same date for 0 days', () => {
    expect(addDays('2025-03-10', 0)).toBe('2025-03-10');
  });

  it.each(['2025-02-30', '2025-13-01', '2025-3-1', '2025-03-01T00:00:00Z', ''])(
    'rejects %p, which is not a calendar date',
    (date) => {
      expect(() => addDays(date, 1)).toThrow(RangeError);
    },
  );

  it('rejects part of a day', () => {
    expect(() => addDays('2025-03-10', 0.5)).toThrow(RangeError);
  });
});

describe('daysBetween', () => {
  it.each([
    ['the same day', '2025-03-10', '2025-03-10', 0],
    ['a month end', '2025-04-30', '2025-05-01', 1],
    ['a year end', '2025-12-31', '2026-01-01', 1],
    ['a leap day', '2024-02-28', '2024-03-01', 2],
    ['the spring clock change', '2025-03-29', '2025-03-31', 2],
    ['an earlier date', '2025-03-10', '2025-03-01', -9],
  ])('counts days over %s', (_case, from, to, expected) => {
    expect(daysBetween(from, to)).toBe(expected);
  });

  it('rejects a date that does not exist', () => {
    expect(() => daysBetween('2025-03-10', '2025-02-29')).toThrow(RangeError);
  });
});
