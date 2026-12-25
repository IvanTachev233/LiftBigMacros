import { CHART_RANGES, dateTicks, rangeStart } from './chart-range';

describe('Chart ranges', () => {
  it('run from one week to everything', () => {
    expect(CHART_RANGES).toEqual(['1W', '1M', '3M', '6M', '1Y', 'All']);
  });

  it('start so that they include the last day, a week being seven days', () => {
    const starts = CHART_RANGES.map((range) => rangeStart(range, '2026-12-25'));
    expect(starts).toEqual(['2026-12-19', '2026-11-25', '2026-09-25', '2026-06-25', '2025-12-25', null]);
  });

  it('start on the last day of a month that is too short', () => {
    expect(rangeStart('1M', '2026-03-31')).toBe('2026-02-28');
    expect(rangeStart('6M', '2028-08-31')).toBe('2028-02-29');
    expect(rangeStart('1Y', '2028-02-29')).toBe('2027-02-28');
    expect(rangeStart('1M', '2026-01-15')).toBe('2025-12-15');
  });
});

describe('Date ticks', () => {
  const labels = (from: string, to: string) => dateTicks(from, to).map(({ label }) => label);

  it('are days that end on the last one, up to three months', () => {
    expect(labels('2026-12-19', '2026-12-25')).toEqual(['19 Dec', '21 Dec', '23 Dec', '25 Dec']);
    const ticks = dateTicks('2026-09-25', '2026-12-25');
    expect(ticks.length).toBeLessThanOrEqual(5);
    expect(ticks.slice(-1)[0]).toEqual({ date: '2026-12-25', label: '25 Dec' });
  });

  it('are the starts of months from then on, with the year when there is more than one of a month', () => {
    expect(labels('2026-06-25', '2026-12-25')).toEqual(['Aug', 'Oct', 'Dec']);
    expect(labels('2025-12-25', '2026-12-25')).toEqual(['Mar', 'Jun', 'Sep', 'Dec']);
    const years = dateTicks('2006-12-12', '2026-12-25');
    expect(years.length).toBeLessThanOrEqual(5);
    expect(years.slice(-1)[0]).toEqual({ date: '2026-12-01', label: 'Dec 2026' });
  });

  it('are one for a single day', () => {
    expect(dateTicks('2026-12-25', '2026-12-25')).toEqual([{ date: '2026-12-25', label: '25 Dec' }]);
  });
});
