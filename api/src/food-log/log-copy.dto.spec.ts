import { messagesFor } from '../../test/validation-messages';
import { addDays } from '../expenditure/day';
import { CopyEntriesDto } from './log-copy.dto';

const DATE = '2026-03-01';
const DATES =
  'dates must be 1 to 366 different dates between 1900 and 2199, written as YYYY-MM-DD';
const IDS = 'entryIds must be 1 to 500 different ids';
const SOURCE = 'entryIds or fromDate must be given, not both';

const idOf = (n: number) =>
  `b6f7c1de-0000-4000-8000-${String(n).padStart(12, '0')}`;
const idsUpTo = (count: number) =>
  Array.from({ length: count }, (_, i) => idOf(i));
const datesUpTo = (count: number) =>
  Array.from({ length: count }, (_, i) => addDays(DATE, i));

const check = (body: object) => messagesFor(CopyEntriesDto, body);

describe('CopyEntriesDto', () => {
  it('takes chosen entries or a whole day', async () => {
    expect(await check({ dates: [DATE], entryIds: [idOf(1)] })).toEqual([]);
    expect(await check({ dates: [DATE], fromDate: DATE })).toEqual([]);
    // null counts as left out
    const both = { entryIds: null, fromDate: DATE };
    expect(await check({ dates: [DATE], ...both })).toEqual([]);
  });

  it('refuses neither and both', async () => {
    for (const source of [
      {},
      { entryIds: null, fromDate: null },
      { entryIds: [idOf(1)], fromDate: DATE },
    ]) {
      expect(await check({ dates: [DATE], ...source })).toEqual([SOURCE]);
    }
  });

  it('takes 1 to 366 dates', async () => {
    const copyTo = (dates: unknown) => check({ dates, fromDate: DATE });
    expect(await copyTo(datesUpTo(366))).toEqual([]);
    expect(await copyTo(['1900-01-01', '2199-12-31'])).toEqual([]);
    for (const dates of [[], datesUpTo(367)]) {
      expect(await copyTo(dates)).toEqual([DATES]);
    }
  });

  it.each([
    ['nothing', undefined],
    ['null', null],
    ['one date that is not in a list', DATE],
    ['an object', { 0: DATE, length: 1 }],
    ['the same date twice', [DATE, '2026-03-02', DATE]],
    ['a date that is not in the calendar', [DATE, '2026-02-30']],
    ['a date the API does not take', ['2200-01-01']],
    ['a list in the list', [[DATE]]],
    ['a number', [20260301]],
    ['null in the list', [DATE, null]],
  ])('refuses %s as the dates', async (_, dates) => {
    expect(await check({ dates, fromDate: DATE })).toEqual([DATES]);
  });

  it('takes 1 to 500 entries', async () => {
    const copyOf = (entryIds: string[]) => check({ dates: [DATE], entryIds });
    expect(await copyOf(idsUpTo(500))).toEqual([]);
    for (const ids of [[], idsUpTo(501)]) {
      expect(await copyOf(ids)).toEqual([IDS]);
    }
  });

  it.each([
    ['one id that is not in a list', idOf(1)],
    ['a number', 5],
    ['the same id twice', [idOf(1), idOf(2), idOf(1)]],
    ['the same id in capitals', [idOf(1), idOf(1).toUpperCase()]],
    ['an id that is not one', [idOf(1), 'lunch']],
    ['a list in the list', [[idOf(1)]]],
    ['null in the list', [null]],
  ])('refuses %s as the entries', async (_, entryIds) => {
    expect(await check({ dates: [DATE], entryIds })).toEqual([IDS]);
  });

  it('refuses a day to copy that is not in the calendar', async () => {
    expect(await check({ dates: [DATE], fromDate: '2026-02-30' })).toEqual([
      'fromDate must be a real date between 1900 and 2199, written as YYYY-MM-DD',
    ]);
  });
});
