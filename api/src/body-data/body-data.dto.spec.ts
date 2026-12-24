import { messagesFor } from '../../test/validation-messages';
import { ActivityLevel, Sex } from '../expenditure/starting-expenditure';
import { SaveBodyDataDto } from './body-data.dto';

const SEX = 'Sex is either male or female';
const YEAR =
  'Year of birth is a whole number from 1926 to 2008, for an age of 18 to 100';
const HEIGHT = 'Height is between 100 and 250 cm';
const DECIMALS = 'Height is a number of cm with at most one decimal place';
const ACTIVITY =
  'Activity level is mostly sitting, lightly active, moderately active, very active or extremely active';

// Made up
const BODY = {
  sex: 'FEMALE',
  yearOfBirth: 1986,
  heightCm: 165,
  activityLevel: 'LIGHTLY_ACTIVE',
};
const check = (changes: object) =>
  messagesFor(SaveBodyDataDto, { ...BODY, ...changes });

// JavaScript writes 1e-7 with an exponent and no decimal point
const WRONG_TYPES: [string, unknown][] = [
  ['text', '180'],
  ['empty text', ''],
  ['null', null],
  ['nothing', undefined],
  ['a list', [180]],
  ['an object', {}],
  ['true', true],
  ['not a number', Number.NaN],
  ['infinity', Number.POSITIVE_INFINITY],
  ['a tiny number', 1e-7],
  ['a tiny number below 0', -1e-7],
];

describe('SaveBodyDataDto', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date('2026-12-24T12:00:00Z') });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('says something about every field that is missing', async () => {
    expect(await messagesFor(SaveBodyDataDto, {})).toEqual([
      SEX,
      YEAR,
      DECIMALS,
      ACTIVITY,
    ]);
  });

  describe('sex', () => {
    it.each(Object.values(Sex))('accepts %s', async (sex) => {
      expect(await check({ sex })).toEqual([]);
    });

    it.each([...WRONG_TYPES, ['another word', 'OTHER'], ['a list', ['MALE']]])(
      'refuses %s',
      async (_, sex) => {
        expect(await check({ sex })).toEqual([SEX]);
      },
    );
  });

  describe('activity level', () => {
    it.each(Object.values(ActivityLevel))('accepts %s', async (level) => {
      expect(await check({ activityLevel: level })).toEqual([]);
    });

    it.each([...WRONG_TYPES, ['a factor', 1.375], ['a list', ['VERY_ACTIVE']]])(
      'refuses %s',
      async (_, activityLevel) => {
        expect(await check({ activityLevel })).toEqual([ACTIVITY]);
      },
    );
  });

  describe('height', () => {
    it.each([100, 100.1, 165, 180.5, 249.9, 250])(
      'accepts %d cm',
      async (heightCm) => {
        expect(await check({ heightCm })).toEqual([]);
      },
    );

    it.each([99.9, 250.1, 0, -180, 1.8])('refuses %d cm', async (heightCm) => {
      expect(await check({ heightCm })).toEqual([HEIGHT]);
    });

    it.each([180.25, 100.01])(
      'refuses %d cm, with more than one decimal place',
      async (heightCm) => {
        expect(await check({ heightCm })).toEqual([DECIMALS]);
      },
    );

    it.each(WRONG_TYPES)('refuses %s', async (_, heightCm) => {
      expect(await check({ heightCm })).toContain(DECIMALS);
    });

    it.each([undefined, null, '180', [180], 99.9, 99.95, 250.55, 1e-7])(
      'says nothing twice about %p',
      async (heightCm) => {
        const messages = await check({ heightCm });
        expect(messages).toEqual([...new Set(messages)]);
      },
    );
  });

  describe('year of birth', () => {
    // Ages 100 and 18 in 2026
    it.each([1926, 1927, 1986, 2007, 2008])('accepts %d', async (year) => {
      expect(await check({ yearOfBirth: year })).toEqual([]);
    });

    it.each([1925, 2009, 2026, 2027, 0, -1986, 86, 1986.5])(
      'refuses %d',
      async (year) => {
        expect(await check({ yearOfBirth: year })).toEqual([YEAR]);
      },
    );

    it.each([...WRONG_TYPES, ['a year as text', '1986']])(
      'refuses %s',
      async (_, yearOfBirth) => {
        expect(await check({ yearOfBirth })).toEqual([YEAR]);
      },
    );

    it('moves on with the year, and so does its message', async () => {
      const NEXT_YEAR =
        'Year of birth is a whole number from 1927 to 2009, for an age of 18 to 100';

      jest.setSystemTime(new Date('2026-12-31T23:59:59Z'));
      expect(await check({ yearOfBirth: 1926 })).toEqual([]);
      expect(await check({ yearOfBirth: 2009 })).toEqual([YEAR]);

      jest.setSystemTime(new Date('2027-01-01T00:00:00Z'));
      expect(await check({ yearOfBirth: 1926 })).toEqual([NEXT_YEAR]);
      expect(await check({ yearOfBirth: 2009 })).toEqual([]);
    });
  });
});
