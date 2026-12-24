import { IsOptional, ValidateBy, ValidationArguments } from 'class-validator';
import { IsBetween } from '../common/is-between';
import { hasDecimals, IsDecimal } from '../common/is-decimal';
import { IsNested, IsNestedList } from '../common/is-nested';
import { IsName, Trim } from '../common/name';
import { roundTo } from './nutrition';

// The limits of a food (draft — Ivan to confirm)
export const MAX_NAME_LENGTH = 100;
// Decimal places of calories, macros and grams as typed, in entries too
export const TYPED_PLACES = 1;
const MAX_SERVING_NAME_LENGTH = 50;
const MAX_SERVINGS = 20;
// Of a serving, and of the weight the values are typed for
const MIN_GRAMS = 0.1;
const MAX_GRAMS = 5000;
// Pure fat has 900 kcal per 100 g; a small serving's rounding can add to it
const MAX_KCAL_PER_100G = 1000;
const MAX_MACRO_PER_100G = 100;

// From 0 to `max` per 100 g, whatever weight the value was typed for. Says
// nothing when the value is not a number or the weight is refused: those have
// their own messages
function IsAtMostPer100g(max: number): PropertyDecorator {
  const per100g = (value: number, grams: number) => (value * 100) / grams;
  return ValidateBy({
    name: 'isAtMostPer100g',
    validator: {
      validate: (value: unknown, args?: ValidationArguments) => {
        if (typeof value !== 'number') return true;
        if (value < 0) return false;
        const { grams } = args?.object as NutritionDto;
        if (!hasDecimals(grams, TYPED_PLACES)) return true;
        if (grams < MIN_GRAMS || grams > MAX_GRAMS) return true;
        // Rounded: 0.7 g of 0.7 g comes to slightly more than 100
        return roundTo(per100g(value, grams), 6) <= max;
      },
      defaultMessage: (args?: ValidationArguments) => {
        const value = args?.value as number;
        if (value < 0) return `${args?.property} must not be below 0`;
        const { grams } = args?.object as NutritionDto;
        const share = roundTo(per100g(value, grams), 3);
        return `${args?.property} is ${value} for ${grams} g, which comes to ${share} per 100 g; the most is ${max}`;
      },
    },
  });
}

// "Slice" and "slice" are the same name (draft — Ivan to confirm)
function HaveOwnNames(): PropertyDecorator {
  return ValidateBy({
    name: 'haveOwnNames',
    validator: {
      validate: (servings: unknown) => {
        if (!Array.isArray(servings)) return true;
        const names = servings
          .map((serving: Partial<ServingDto>) => serving.name)
          .filter((name) => typeof name === 'string')
          .map((name) => name.toLowerCase());
        return new Set(names).size === names.length;
      },
      defaultMessage: () => 'servings must each have their own name',
    },
  });
}

/**
 * Calories and macros as typed, with the weight they were typed for. All four
 * are needed; only a quick add can leave a macro out (draft — Ivan to confirm).
 */
export class NutritionDto {
  @IsDecimal(TYPED_PLACES)
  @IsBetween(MIN_GRAMS, MAX_GRAMS)
  grams!: number;

  @IsDecimal(TYPED_PLACES)
  @IsAtMostPer100g(MAX_KCAL_PER_100G)
  kcal!: number;

  @IsDecimal(TYPED_PLACES)
  @IsAtMostPer100g(MAX_MACRO_PER_100G)
  proteinG!: number;

  @IsDecimal(TYPED_PLACES)
  @IsAtMostPer100g(MAX_MACRO_PER_100G)
  fatG!: number;

  @IsDecimal(TYPED_PLACES)
  @IsAtMostPer100g(MAX_MACRO_PER_100G)
  carbsG!: number;
}

export class ServingDto {
  @Trim()
  @IsName(MAX_SERVING_NAME_LENGTH)
  name!: string;

  @IsDecimal(TYPED_PLACES)
  @IsBetween(MIN_GRAMS, MAX_GRAMS)
  grams!: number;
}

export class SaveFoodDto {
  @Trim()
  @IsName(MAX_NAME_LENGTH)
  name!: string;

  @IsNested(() => NutritionDto)
  nutrition!: NutritionDto;

  @IsOptional()
  @IsNestedList(() => ServingDto, MAX_SERVINGS)
  @HaveOwnNames()
  servings?: ServingDto[] | null;
}
