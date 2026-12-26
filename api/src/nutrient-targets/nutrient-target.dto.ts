import { IsEnum, IsIn, ValidateIf } from 'class-validator';
import { IsBetween } from '../common/is-between';
import { IsDecimal } from '../common/is-decimal';
import {
  NUTRIENT_NAMES,
  NUTRIENT_PLACES,
  type NutrientName,
} from '../foods/nutrients';
import { NutrientTargetKind } from './default-targets';

// In the nutrient's own unit (draft — Ivan to confirm)
const MIN_AMOUNT = 0.001;
const MAX_AMOUNT = 100_000;

/** The `:nutrient` of a route */
export class NutrientParamDto {
  @IsIn(NUTRIENT_NAMES, { message: 'There is no such nutrient' })
  nutrient!: NutrientName;
}

// The app shows these messages
export class SaveNutrientTargetDto {
  @IsEnum(NutrientTargetKind, {
    message: 'A target is to reach at least, to stay below, or no target',
  })
  kind!: NutrientTargetKind;

  /** Not looked at for no target */
  @ValidateIf(
    ({ kind }: SaveNutrientTargetDto) => kind !== NutrientTargetKind.NONE,
  )
  @IsDecimal(
    NUTRIENT_PLACES,
    `The amount is a number with at most ${NUTRIENT_PLACES} decimal places`,
  )
  @IsBetween(
    MIN_AMOUNT,
    MAX_AMOUNT,
    'The amount is above 0 and at most 100,000',
  )
  amount?: number | null;
}
