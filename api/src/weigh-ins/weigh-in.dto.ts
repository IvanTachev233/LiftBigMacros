import { IsBetween } from '../common/is-between';
import { IsDecimal } from '../common/is-decimal';

// Limits from docs/spec.md, "Weigh-ins" (draft — Ivan to confirm)
export const MIN_KG = 20;
export const MAX_KG = 400;
export const KG_PLACES = 1;
export const OUTSIDE_KG_LIMITS = `A weigh-in is between ${MIN_KG} and ${MAX_KG} kg`;

export class SaveWeighInDto {
  @IsDecimal(KG_PLACES, 'A weigh-in is a number with at most one decimal place')
  @IsBetween(MIN_KG, MAX_KG, OUTSIDE_KG_LIMITS)
  weightKg!: number;
}
