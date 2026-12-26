import { intakeDay } from '../nutrition/nutrition.testing';
import { currentStreak, daysThisWeek, foodMarks, longestStreak, monthOf, weighInMarks } from './habits';
import { TODAY, weighIn } from './trends.testing';

describe('Habits', () => {
  const marksOn = (...dates: string[]) => weighInMarks(dates.map((date) => weighIn(date, 70)), TODAY);

  it('have a mark for each day with food, half for one partly logged', () => {
    const marks = foodMarks(
      [
        intakeDay('2026-12-21', 2000),
        intakeDay('2026-12-22', 0),
        intakeDay('2026-12-23', 0, { partlyLogged: true }),
        intakeDay('2026-12-24', 900, { partlyLogged: true }),
        intakeDay('2026-12-26', 2000),
      ],
      TODAY,
    );
    expect(Array.from(marks)).toEqual([
      ['2026-12-21', 'done'],
      ['2026-12-23', 'half'],
      ['2026-12-24', 'half'],
    ]);
  });

  it('leave out a weigh-in still to come', () => {
    expect(marksOn('2026-12-24', '2026-12-26').size).toBe(1);
  });

  it('count the days of this week from Monday', () => {
    // The 20th is a Sunday
    expect(daysThisWeek(marksOn('2026-12-20', '2026-12-21', '2026-12-25'), TODAY)).toBe(2);
    expect(daysThisWeek(marksOn(), TODAY)).toBe(0);
  });

  it('keep a streak until today is over', () => {
    expect(currentStreak(marksOn('2026-12-23', '2026-12-24', '2026-12-25'), TODAY)).toBe(3);
    expect(currentStreak(marksOn('2026-12-23', '2026-12-24'), TODAY)).toBe(2);
    expect(currentStreak(marksOn('2026-12-22', '2026-12-23'), TODAY)).toBe(0);
    expect(currentStreak(marksOn(), TODAY)).toBe(0);
  });

  it('know the longest streak, over the end of a month too', () => {
    expect(longestStreak(marksOn('2026-11-29', '2026-11-30', '2026-12-01', '2026-12-10', '2026-12-11'))).toBe(3);
    expect(longestStreak(marksOn())).toBe(0);
  });

  it('lay out a month from Monday, and ask only for the days from the first mark to today', () => {
    // 1 December 2026 is a Tuesday
    const december = monthOf('2026-12', marksOn('2026-12-21', '2026-12-23'), TODAY);
    expect(december.lead).toBe(1);
    expect(december.days.length).toBe(31);
    expect([december.marked, december.asked, december.half]).toEqual([2, 5, 0]);
    expect(december.days[20]).toEqual({ date: '2026-12-21', day: 21, mark: 'done', asked: true });
    expect(december.days[25].asked).toBeFalse();
    expect(monthOf('2026-02', marksOn(), TODAY).days.length).toBe(28);
  });
});
