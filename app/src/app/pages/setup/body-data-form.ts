import { ActivityLevel, BodyData, Sex } from '../../core/body-data.service';
import { Refusal, typedNumber } from '../../core/typed-number';

// The limits of the API's body-data.dto.ts. Change both together.
const HEIGHT = { places: 1, min: 100, max: 250 };
const AGE = { min: 18, max: 100 };

// (wording here and below: draft — Ivan to confirm)
export const SEXES: { value: Sex; label: string }[] = [
  { value: 'MALE', label: 'Male' },
  { value: 'FEMALE', label: 'Female' },
];

export const ACTIVITY_LEVELS: { value: ActivityLevel; label: string; means: string }[] = [
  { value: 'MOSTLY_SITTING', label: 'Mostly sitting', means: 'Little or no exercise.' },
  { value: 'LIGHTLY_ACTIVE', label: 'Lightly active', means: 'Light exercise on 1 to 3 days a week.' },
  { value: 'MODERATELY_ACTIVE', label: 'Moderately active', means: 'Exercise on 3 to 5 days a week.' },
  { value: 'VERY_ACTIVE', label: 'Very active', means: 'Hard exercise on 6 or 7 days a week.' },
  { value: 'EXTREMELY_ACTIVE', label: 'Extremely active', means: 'Hard exercise every day, or a physical job.' },
];

/** What is chosen and typed */
export interface BodyDataForm {
  sex: Sex | null;
  yearOfBirth: string;
  heightCm: string;
  activityLevel: ActivityLevel | null;
}

/** The message for each field that is wrong */
export type Problems = Partial<Record<keyof BodyData, string>>;

export const formOf = (data: BodyData | null | undefined): BodyDataForm => ({
  sex: data?.sex ?? null,
  yearOfBirth: data ? String(data.yearOfBirth) : '',
  heightCm: data ? String(data.heightCm) : '',
  activityLevel: data?.activityLevel ?? null,
});

/** The body data as typed, or null when there are problems */
export function readForm(form: BodyDataForm): { data: BodyData | null; problems: Problems } {
  const problems: Problems = {};

  const number = (
    field: 'yearOfBirth' | 'heightCm',
    limits: { places: number; min: number; max: number },
    messages: Record<Refusal, string>,
  ) => {
    const value = typedNumber(form[field], limits);
    if (typeof value === 'number') return value;
    problems[field] = messages[value];
    return NaN;
  };

  // This year is UTC's, as the API doesn't know the user's
  const thisYear = new Date().getUTCFullYear();
  const years = { places: 0, min: thisYear - AGE.max, max: thisYear - AGE.min };
  const yearLimits = `Enter a year from ${years.min} to ${years.max}, for an age of ${AGE.min} to ${AGE.max}.`;
  const heightLimits = `Enter ${HEIGHT.min} to ${HEIGHT.max} cm.`;

  const { sex, activityLevel } = form;
  if (!sex) problems.sex = 'Choose one of the two.';
  const yearOfBirth = number('yearOfBirth', years, {
    empty: 'Enter your year of birth.',
    'not-a-number': 'Enter a year, such as 1990.',
    'too-many-decimals': 'Enter a year, such as 1990.',
    'below-min': yearLimits,
    'above-max': yearLimits,
  });
  const heightCm = number('heightCm', HEIGHT, {
    empty: 'Enter your height.',
    'not-a-number': 'Enter a number, such as 172.5.',
    'too-many-decimals': 'Use at most one decimal place.',
    'below-min': heightLimits,
    'above-max': heightLimits,
  });
  if (!activityLevel) problems.activityLevel = 'Choose an activity level.';

  if (!sex || !activityLevel || Object.keys(problems).length) return { data: null, problems };
  return { data: { sex, yearOfBirth, heightCm, activityLevel }, problems };
}
