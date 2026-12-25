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
// Pure fat has 900 kcal per 100 g
const MAX_KCAL_PER_100G = 1000;
const MAX_MACRO_PER_100G = 100;
// How far a label's rounding may take a value over those, whatever the weight:
// a 4.6 g scoop can say 5 g of protein (draft — Ivan to confirm)
// They must stay under 9 kcal and 9.9 g: at 0.1 g, more would not fit the
// columns that hold the values per 100 g, and those of entries and recipes are
// sized for no more than that either
const KCAL_MARGIN = 5;
const MACRO_MARGIN = 0.5;

// From 0 to what the weight allows: `maxPer100g`, and `margin` on top. Says
// nothing when the value is not a number or the weight is refused: those have
// their own messages
function FitsWeight(maxPer100g: number, margin: number): PropertyDecorator {
  // Rounded: 1000 * 32.3 / 100 + 5 comes to slightly less than 328
  const most = (grams: number) =>
    roundTo((maxPer100g * grams) / 100 + margin, TYPED_PLACES);
  return ValidateBy({
    name: 'fitsWeight',
    validator: {
      validate: (value: unknown, args?: ValidationArguments) => {
        if (typeof value !== 'number') return true;
        if (value < 0) return false;
        const { grams } = args?.object as NutritionDto;
        if (!hasDecimals(grams, TYPED_PLACES)) return true;
        if (grams < MIN_GRAMS || grams > MAX_GRAMS) return true;
        return value <= most(grams);
      },
      defaultMessage: (args?: ValidationArguments) => {
        const value = args?.value as number;
        if (value < 0) return `${args?.property} must not be below 0`;
        const { grams } = args?.object as NutritionDto;
        return `${args?.property} is ${value} for ${grams} g; the most is ${most(grams)}`;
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
  @FitsWeight(MAX_KCAL_PER_100G, KCAL_MARGIN)
  kcal!: number;

  @IsDecimal(TYPED_PLACES)
  @FitsWeight(MAX_MACRO_PER_100G, MACRO_MARGIN)
  proteinG!: number;

  @IsDecimal(TYPED_PLACES)
  @FitsWeight(MAX_MACRO_PER_100G, MACRO_MARGIN)
  fatG!: number;

  @IsDecimal(TYPED_PLACES)
  @FitsWeight(MAX_MACRO_PER_100G, MACRO_MARGIN)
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
