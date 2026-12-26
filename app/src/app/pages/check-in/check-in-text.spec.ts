import { NoSuggestionReason } from '../../core/check-ins.service';
import { burnNote, intakeNote, noSuggestionText, suggestionNote, trendNote, weekShort, weekText } from './check-in-text';
import { fakeCheckIn } from './check-in.testing';

describe('the texts of the check-in', () => {
  it('name the week, with both months when there are two', () => {
    const week = { weekStartsOn: '2026-12-21', weekEndsOn: '2026-12-27' };
    expect(weekText(week)).toBe('21 to 27 December');
    expect(weekShort(week)).toBe('21–27 December');
    expect(weekText({ weekStartsOn: '2026-12-28', weekEndsOn: '2027-01-03' })).toBe('28 December to 3 January');
  });

  for (const [change, planned, text] of [
    [-0.2, -0.25, 'You planned −0.25 kg. A small difference like this is normal.'],
    [0.1, -0.05, 'You planned −0.05 kg. A small difference like this is normal.'],
    [-1, -0.5, 'You planned −0.5 kg. This was faster.'],
    [0.2, 0.5, 'You planned +0.5 kg. This was slower.'],
    [0.4, -0.5, 'You planned −0.5 kg. Your weight went the other way.'],
    [0.1, 0, 'You planned to keep your weight. A small change like this is normal.'],
    [0.5, 0, 'You planned to keep your weight.'],
    [null, -0.5, 'There is no trend weight from before this week to compare with.'],
  ] as const) {
    it(`say of ${change} kg against ${planned}: ${text}`, () => {
      expect(trendNote(change, planned)).toBe(text);
    });
  }

  for (const [average, target, days, text] of [
    [2390.4, 2400, 7, '10 kcal under your target.'],
    [2500, 2400, 5, '100 kcal over your target. From 5 days.'],
    [2400.3, 2400, 1, 'Exactly on your target. From 1 day.'],
    [2400, null, 7, ''],
    [null, 2400, 0, 'No day of this week can be counted.'],
  ] as const) {
    it(`say of ${average} kcal against ${target}, over ${days} days: ${text}`, () => {
      expect(intakeNote(average, target, days)).toBe(text);
    });
  }

  it('compare what is burned with a week ago, when there is an estimate from then', () => {
    expect(burnNote(2640.2, 2675)).toBe('You burn 35 kcal less than a week ago, when it was 2,675.');
    expect(burnNote(2700, 2675)).toBe('You burn 25 kcal more than a week ago, when it was 2,675.');
    expect(burnNote(2675.4, 2675)).toBe('The same as a week ago.');
    expect(burnNote(2675, null)).toBe('');
  });

  const lose = { kind: 'LOSE', speedKgPerWeek: 0.25 } as const;
  for (const [change, goal, burned, text] of [
    [-25, lose, -35, 'You burn a little less than last week. 25 kcal less a day keeps you losing 0.25 kg a week.'],
    [50, { kind: 'GAIN', speedKgPerWeek: 0.2 }, null, '50 kcal more a day keeps you gaining 0.2 kg a week.'],
    // Burning more is no reason for eating less
    [-25, lose, 40, '25 kcal less a day keeps you losing 0.25 kg a week.'],
    [25, { kind: 'MAINTAIN', speedKgPerWeek: null }, 30, 'You burn a little more than last week. 25 kcal more a day keeps you at your weight.'],
  ] as const) {
    it(`say why the calories change by ${change} at ${goal.kind}, burning ${burned} more`, () => {
      expect(suggestionNote({ kcal: change, macros: true }, goal, burned)).toBe(text);
    });
  }

  it('say when the calories stay', () => {
    expect(suggestionNote({ kcal: 0, macros: true }, lose, 0)).toContain('Only your macros change');
    expect(suggestionNote({ kcal: 0, macros: false }, lose, 0)).toContain('stay as they are');
  });

  for (const [usableDays, reasons, title, line] of [
    [3, ['FEW_USABLE_DAYS'], 'Only 3 days of this week can be counted', 'A new suggestion needs at least 4 days.'],
    [1, ['FEW_USABLE_DAYS'], 'Only 1 day of this week can be counted', 'A new suggestion needs at least 4 days.'],
    [0, ['FEW_USABLE_DAYS', 'ON_PAUSE'], 'No day of this week can be counted', 'Your estimate is also on pause.'],
    [5, ['ON_PAUSE'], 'Your estimate is on pause', 'It stays as it is until you log more'],
    [5, ['NO_CALORIES_LEFT'], 'Your goal leaves no calories to eat', 'Choose a slower speed in Plan'],
  ] as [number, NoSuggestionReason[], string, string][]) {
    it(`name what stands in the way: ${reasons.join(' and ')} with ${usableDays} days`, () => {
      const noSuggestion = reasons.map((reason) => ({ reason, message: '' }));
      const text = noSuggestionText(fakeCheckIn({ usableDays, suggestion: null, noSuggestion }));
      expect(text.title).toBe(title);
      expect(text.lines.join(' ')).toContain(line);
      expect(text.lines[text.lines.length - 1]).toBe('Your targets stay as they are until the next check-in.');
    });
  }
});
