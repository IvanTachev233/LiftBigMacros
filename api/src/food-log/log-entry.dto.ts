import {
  IsBoolean,
  IsOptional,
  IsUUID,
  ValidateBy,
  ValidateIf,
  ValidationArguments,
} from 'class-validator';
import { IsCalendarDate } from '../common/calendar-date';
import { given, HasExactlyOne } from '../common/has-exactly-one';
import { IsBetween } from '../common/is-between';
import { IsDecimal } from '../common/is-decimal';
import { IsNested } from '../common/is-nested';
import { IsName, TrimToNull } from '../common/name';
import type { CalendarDate } from '../expenditure/day';
import { MAX_NAME_LENGTH, TYPED_PLACES } from '../foods/food.dto';

// The limits of an entry (draft — Ivan to confirm)
export const MAX_ENTRY_GRAMS = 10_000;
const MIN_ENTRY_GRAMS = 0.1;
const MIN_SERVING_COUNT = 0.01;
const MAX_SERVING_COUNT = 100;
const SERVING_COUNT_PLACES = 2;
// Of an entry of a recipe too
export const MAX_QUICK_ADD_KCAL = 10_000;
export const MAX_QUICK_ADD_MACRO = 1000;

// HH:MM, without seconds (draft — Ivan to confirm)
const TIME_OF_DAY = /^([01]\d|2[0-3]):[0-5]\d$/;

function IsTimeOfDay({ optional = false } = {}): PropertyDecorator {
  return ValidateBy({
    name: 'isTimeOfDay',
    validator: {
      validate: (value: unknown) =>
        (optional && value === undefined) ||
        (typeof value === 'string' && TIME_OF_DAY.test(value)),
      defaultMessage: (args?: ValidationArguments) =>
        `${args?.property} must be a time of day from 00:00 to 23:59, written as HH:MM`,
    },
  });
}

// Left out is fine, null is not: these fields can't be cleared
const IfGiven = () => ValidateIf((_, value) => value !== undefined);

function HasOneAmount(): PropertyDecorator {
  return ValidateBy({
    name: 'hasOneAmount',
    validator: {
      validate: (_: unknown, args?: ValidationArguments) => {
        const dto = args?.object as LogFoodDto;
        const byServing = given(dto.servingId) && given(dto.servingCount);
        const anyServing = given(dto.servingId) || given(dto.servingCount);
        return given(dto.grams) ? !anyServing : byServing;
      },
      defaultMessage: () => 'Give either grams, or servingId with servingCount',
    },
  });
}

function HasAtMostOneAmount(): PropertyDecorator {
  return ValidateBy({
    name: 'hasAtMostOneAmount',
    validator: {
      validate: (_: unknown, args?: ValidationArguments) => {
        const { grams, servingCount, quickAdd } =
          args?.object as ChangeEntryDto;
        return [grams, servingCount, quickAdd].filter(given).length <= 1;
      },
      defaultMessage: () =>
        'Change only one of grams, servingCount and quickAdd',
    },
  });
}

export class LogFoodDto {
  @IsCalendarDate()
  date!: CalendarDate;

  // Always needed, as the API doesn't know the user's time
  // (draft — Ivan to confirm)
  @IsTimeOfDay()
  time!: string;

  // The amount is checked here, as this field is always there
  @HasOneAmount()
  @IsUUID('all', { message: 'foodId must be an id' })
  foodId!: string;

  @IsOptional()
  @IsDecimal(TYPED_PLACES)
  @IsBetween(MIN_ENTRY_GRAMS, MAX_ENTRY_GRAMS)
  grams?: number | null;

  @IsOptional()
  @IsUUID('all', { message: 'servingId must be an id' })
  servingId?: string | null;

  @IsOptional()
  @IsDecimal(SERVING_COUNT_PLACES)
  @IsBetween(MIN_SERVING_COUNT, MAX_SERVING_COUNT)
  servingCount?: number | null;
}

export class LogRecipeDto {
  @IsCalendarDate()
  date!: CalendarDate;

  @IsTimeOfDay()
  time!: string;

  // The amount is checked here, as this field is always there
  @HasExactlyOne('servingCount', 'grams')
  @IsUUID('all', { message: 'recipeId must be an id' })
  recipeId!: string;

  @IsOptional()
  @IsDecimal(SERVING_COUNT_PLACES)
  @IsBetween(MIN_SERVING_COUNT, MAX_SERVING_COUNT)
  servingCount?: number | null;

  // Of the cooked recipe
  @IsOptional()
  @IsDecimal(TYPED_PLACES)
  @IsBetween(MIN_ENTRY_GRAMS, MAX_ENTRY_GRAMS)
  grams?: number | null;
}

export class QuickAddDto {
  @TrimToNull()
  @IsOptional()
  @IsName(MAX_NAME_LENGTH)
  name?: string | null;

  @IsDecimal(TYPED_PLACES)
  @IsBetween(0, MAX_QUICK_ADD_KCAL)
  kcal!: number;

  @IsOptional()
  @IsDecimal(TYPED_PLACES)
  @IsBetween(0, MAX_QUICK_ADD_MACRO)
  proteinG?: number | null;

  @IsOptional()
  @IsDecimal(TYPED_PLACES)
  @IsBetween(0, MAX_QUICK_ADD_MACRO)
  fatG?: number | null;

  @IsOptional()
  @IsDecimal(TYPED_PLACES)
  @IsBetween(0, MAX_QUICK_ADD_MACRO)
  carbsG?: number | null;
}

export class LogQuickAddDto extends QuickAddDto {
  @IsCalendarDate()
  date!: CalendarDate;

  @IsTimeOfDay()
  time!: string;
}

export class ChangeEntryDto {
  // Not IfGiven, which would skip the check of the amounts with it
  @HasAtMostOneAmount()
  @IsTimeOfDay({ optional: true })
  time?: string;

  @IfGiven()
  @IsDecimal(TYPED_PLACES)
  @IsBetween(MIN_ENTRY_GRAMS, MAX_ENTRY_GRAMS)
  grams?: number;

  @IfGiven()
  @IsDecimal(SERVING_COUNT_PLACES)
  @IsBetween(MIN_SERVING_COUNT, MAX_SERVING_COUNT)
  servingCount?: number;

  @IfGiven()
  @IsNested(() => QuickAddDto)
  quickAdd?: QuickAddDto;
}

export class PartlyLoggedDto {
  @IsBoolean({ message: 'partlyLogged must be true or false' })
  partlyLogged!: boolean;
}
