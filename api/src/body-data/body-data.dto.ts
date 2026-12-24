import { IsEnum, ValidateBy } from 'class-validator';
import { IsBetween } from '../common/is-between';
import { IsDecimal } from '../common/is-decimal';
import { ActivityLevel, Sex } from '../expenditure/starting-expenditure';

// Limits from docs/spec.md, "Expenditure" (draft — Ivan to confirm)
const MIN_CM = 100;
const MAX_CM = 250;
const MIN_AGE = 18;
const MAX_AGE = 100;

// The years of birth those ages have now. Age is this year minus the year of
// birth, and this year is UTC's, as the API doesn't know the user's today
// (both: draft — Ivan to confirm)
function yearsOfBirth(): { first: number; last: number } {
  const thisYear = new Date().getUTCFullYear();
  return { first: thisYear - MAX_AGE, last: thisYear - MIN_AGE };
}

// Worked out for each request: a server can run past the end of a year
function IsYearOfBirth(): PropertyDecorator {
  return ValidateBy({
    name: 'isYearOfBirth',
    validator: {
      validate: (value: unknown) => {
        const { first, last } = yearsOfBirth();
        return (
          typeof value === 'number' &&
          Number.isInteger(value) &&
          value >= first &&
          value <= last
        );
      },
      defaultMessage: () => {
        const { first, last } = yearsOfBirth();
        return `Year of birth is a whole number from ${first} to ${last}, for an age of ${MIN_AGE} to ${MAX_AGE}`;
      },
    },
  });
}

// Saved as a whole, so every field is needed. The app shows these messages.
export class SaveBodyDataDto {
  @IsEnum(Sex, { message: 'Sex is either male or female' })
  sex!: Sex;

  @IsYearOfBirth()
  yearOfBirth!: number;

  // To 0.1 cm, as a weigh-in is to 0.1 kg (draft — Ivan to confirm)
  @IsDecimal(1, 'Height is a number of cm with at most one decimal place')
  @IsBetween(MIN_CM, MAX_CM, `Height is between ${MIN_CM} and ${MAX_CM} cm`)
  heightCm!: number;

  @IsEnum(ActivityLevel, {
    message:
      'Activity level is mostly sitting, lightly active, moderately active, very active or extremely active',
  })
  activityLevel!: ActivityLevel;
}
