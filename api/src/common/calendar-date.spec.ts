import { ClassConstructor, plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  DateParamDto,
  DateRangeDto,
  IsCalendarDate,
  IsTodaySomewhere,
} from './calendar-date';

const messagesFor = async (dto: ClassConstructor<object>, input: object) =>
  (await validate(plainToInstance(dto, input))).flatMap((error) =>
    Object.values(error.constraints ?? {}),
  );

describe('DateParamDto', () => {
  it.each(['2026-12-23', '2024-02-29', '1900-01-01', '2199-12-31'])(
    'accepts %s',
    async (date) => {
      expect(await messagesFor(DateParamDto, { date })).toEqual([]);
    },
  );

  it.each([
    ['a day the month does not have', '2026-02-30'],
    ['29 February outside a leap year', '2026-02-29'],
    ['a month that does not exist', '2026-13-01'],
    ['a date without its zeros', '2026-1-5'],
    ['another way of writing dates', '23/12/2026'],
    ['a timestamp', '2026-12-23T08:00:00Z'],
    ['a year Postgres does not have', '0000-01-01'],
    ['the day before the first allowed', '1899-12-31'],
    ['the day after the last allowed', '2200-01-01'],
    ['empty text', ''],
    ['a number', 20261223],
    ['a list', ['2026-12-23']],
    ['null', null],
    ['nothing', undefined],
  ])('refuses %s', async (_, date) => {
    expect(await messagesFor(DateParamDto, { date })).toEqual([
      'date must be a real date between 1900 and 2199, written as YYYY-MM-DD',
    ]);
  });
});

describe('DateRangeDto', () => {
  it.each([
    ['no bounds', {}],
    ['only from', { from: '2026-12-01' }],
    ['only to', { to: '2026-12-01' }],
    ['both', { from: '2026-12-01', to: '2026-12-23' }],
    ['a single day', { from: '2026-12-01', to: '2026-12-01' }],
  ])('accepts %s', async (_, range) => {
    expect(await messagesFor(DateRangeDto, range)).toEqual([]);
  });

  it('refuses from after to', async () => {
    const range = { from: '2026-12-02', to: '2026-12-01' };
    expect(await messagesFor(DateRangeDto, range)).toEqual([
      'from must not be after to',
    ]);
  });

  it('names the bound that is not a date', async () => {
    const from = { from: '2026-02-30', to: '2026-12-01' };
    const to = { from: '2026-12-01', to: 'today' };
    const rest =
      'must be a real date between 1900 and 2199, written as YYYY-MM-DD';
    expect(await messagesFor(DateRangeDto, from)).toEqual([`from ${rest}`]);
    expect(await messagesFor(DateRangeDto, to)).toEqual([`to ${rest}`]);
  });
});

describe('IsTodaySomewhere', () => {
  class TodayDto {
    @IsCalendarDate()
    @IsTodaySomewhere('Not today: $value')
    date!: string;
  }

  beforeEach(() => {
    jest.useFakeTimers({ now: new Date('2026-12-31T23:30:00Z') });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it.each(['2026-12-30', '2026-12-31', '2027-01-01'])(
    'accepts %s late on 31 December in UTC',
    async (date) => {
      expect(await messagesFor(TodayDto, { date })).toEqual([]);
    },
  );

  it.each(['2026-12-29', '2027-01-02'])('refuses %s then', async (date) => {
    expect(await messagesFor(TodayDto, { date })).toEqual([
      `Not today: ${date}`,
    ]);
  });

  it('leaves what is not a date to the other check', async () => {
    expect(await messagesFor(TodayDto, { date: 'today' })).toEqual([
      'date must be a real date between 1900 and 2199, written as YYYY-MM-DD',
    ]);
  });
});
