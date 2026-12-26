import { addDays } from '../log/days';
import { intakeDay } from '../nutrition/nutrition.testing';
import { averageOf, averagedDays, barValues, barsOf, isUsable } from './bars';
import { changesOf } from './changes';

const TODAY = '2026-12-25';

describe('Bars over a range', () => {
  it('are days up to a month, with the weekday in a week', () => {
    const week = barsOf('2026-12-19', TODAY);
    expect(week.unit).toBe('day');
    expect(week.bars.map(({ label }) => label)).toEqual(['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri']);
    const month = barsOf('2026-11-25', TODAY);
    expect([month.unit, month.bars.length, month.bars[0].label]).toEqual(['day', 31, '25 Nov']);
  });

  it('are weeks up to six months, counted back from the last day', () => {
    const { unit, bars } = barsOf('2026-11-20', TODAY);
    expect(unit).toBe('week');
    // 36 days: five weeks and a day
    expect(bars.map(({ from, to }) => `${from} ${to}`)).toEqual([
      '2026-11-20 2026-11-20',
      '2026-11-21 2026-11-27',
      '2026-11-28 2026-12-04',
      '2026-12-05 2026-12-11',
      '2026-12-12 2026-12-18',
      '2026-12-19 2026-12-25',
    ]);
    expect(barsOf('2026-06-25', TODAY).unit).toBe('week');
  });

  it('are calendar months from there, with the year when there is more than one', () => {
    const { unit, bars } = barsOf('2025-12-26', TODAY);
    expect(unit).toBe('month');
    expect(bars.length).toBe(13);
    expect(bars[0]).toEqual({ from: '2025-12-26', to: '2025-12-31', label: 'Dec 25' });
    expect(bars[2]).toEqual({ from: '2026-02-01', to: '2026-02-28', label: 'Feb 26' });
    expect(bars[12]).toEqual({ from: '2026-12-01', to: TODAY, label: 'Dec 26' });
    expect(barsOf('2026-01-10', TODAY).bars[0].label).toBe('Jan');
  });

  it('show a day as it is, and the average of the days that count in a longer one', () => {
    const days = [
      intakeDay('2026-12-21', 2000),
      intakeDay('2026-12-22', 1000, { partlyLogged: true }),
      intakeDay('2026-12-23', 2400),
      intakeDay(TODAY, 300),
    ];
    const values = (from: string) =>
      barValues(barsOf(from, TODAY), days, ({ kcal }) => kcal, (day) => isUsable(day, TODAY));
    expect(values('2026-12-19')).toEqual([null, null, 2000, 1000, 2400, null, 300]);
    expect(values('2026-11-20')).toEqual([null, null, null, null, null, 2200]);
  });

  it('count a day only once it is over, fully logged and has calories', () => {
    expect(isUsable(intakeDay('2026-12-24', 2000), TODAY)).toBeTrue();
    expect(isUsable(intakeDay(TODAY, 2000), TODAY)).toBeFalse();
    expect(isUsable(intakeDay('2026-12-24', 0), TODAY)).toBeFalse();
    expect(isUsable(intakeDay('2026-12-24', 900, { partlyLogged: true }), TODAY)).toBeFalse();
  });

  it('average what is known, and nothing is not 0', () => {
    expect(averageOf([10, null, 20, undefined])).toBe(15);
    expect(averageOf([null])).toBeNull();
    expect(averageOf([])).toBeNull();
  });

  it('average as many days as the range has, up to yesterday', () => {
    expect(averagedDays('1W', '2026-01-01', TODAY)).toEqual({ from: '2026-12-18', to: '2026-12-24' });
    expect(averagedDays('All', '2026-12-01', TODAY)).toEqual({ from: '2026-12-01', to: '2026-12-24' });
    // Its first day isn't over
    expect(averagedDays('All', TODAY, TODAY)).toBeNull();
  });
});

describe('The changes below a chart', () => {
  const days = (count: number) =>
    Array.from({ length: count }, (_, i) => ({ date: addDays('2026-01-01', i), value: i * 2 }));
  const names = (count: number) => changesOf(days(count), String, 'kg').map(({ name, value }) => `${name}: ${value}`);

  it('go back as far as there are days', () => {
    expect(names(91)).toEqual([
      'Last 3 days: 6',
      'Last 7 days: 14',
      'Last 14 days: 28',
      'Last 30 days: 60',
      'Last 90 days: 180',
    ]);
    expect(names(4)).toEqual(['Last 3 days: 6']);
    expect(names(3)).toEqual([]);
    expect(names(0)).toEqual([]);
  });
});
