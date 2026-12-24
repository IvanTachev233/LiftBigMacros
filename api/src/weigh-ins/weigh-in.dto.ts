import { IsBetween } from '../common/is-between';
import { IsDecimal } from '../common/is-decimal';

// Limits from docs/spec.md, "Weigh-ins" (draft — Ivan to confirm)
const MIN_KG = 20;
const MAX_KG = 400;

export class SaveWeighInDto {
  @IsDecimal(1, 'A weigh-in is a number with at most one decimal place')
  @IsBetween(MIN_KG, MAX_KG, `A weigh-in is between ${MIN_KG} and ${MAX_KG} kg`)
  weightKg!: number;
}
