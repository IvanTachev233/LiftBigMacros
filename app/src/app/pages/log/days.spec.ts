import { dayInSentence, dayTitle, mondayOf, weekFrom } from './days';

describe('The days of the log', () => {
  it('names the days around today, and any other by its weekday and date', () => {
    const titles = ['2025-12-31', '2026-01-01', '2026-01-02', '2026-01-03', '2025-09-30'].map((date) =>
      dayTitle(date, '2026-01-01'),
    );
    expect(titles).toEqual(['Yesterday', 'Today', 'Tomorrow', 'Sat 3 Jan', 'Tue 30 Sep']);
  });

  it('names them within a sentence', () => {
    const names = ['2025-12-31', '2026-01-02', '2026-01-03'].map((date) => dayInSentence(date, '2026-01-01'));
    expect(names).toEqual(['yesterday', 'tomorrow', 'Sat 3 Jan']);
  });

  it('starts a week on Monday', () => {
    expect(['2026-12-21', '2026-12-25', '2026-12-27', '2026-12-28'].map(mondayOf)).toEqual([
      '2026-12-21',
      '2026-12-21',
      '2026-12-21',
      '2026-12-28',
    ]);
  });

  it('gives the seven days of a week, over the end of a year too', () => {
    const week = weekFrom('2026-12-28', '2027-01-01');
    expect(week.map(({ weekday }) => weekday).join('')).toBe('MTWTFSS');
    expect(week.map(({ day }) => day)).toEqual([28, 29, 30, 31, 1, 2, 3]);
    expect(week.filter(({ today }) => today).map(({ date }) => date)).toEqual(['2027-01-01']);
  });
});
