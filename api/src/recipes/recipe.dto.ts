import { IsOptional, IsUUID } from 'class-validator';
import { HasExactlyOne } from '../common/has-exactly-one';
import { IsBetween } from '../common/is-between';
import { IsDecimal } from '../common/is-decimal';
import { IsNestedList } from '../common/is-nested';
import { IsName, Trim } from '../common/name';
import { MAX_ENTRY_GRAMS } from '../food-log/log-entry.dto';
import { MAX_NAME_LENGTH, TYPED_PLACES } from '../foods/food.dto';

// The limits of a recipe; its name has a food's (draft — Ivan to confirm)
const MIN_SERVINGS = 1;
const MAX_SERVINGS = 100;
const MIN_GRAMS = 0.1;
const MAX_COOKED_GRAMS = 50_000;
const MIN_INGREDIENTS = 1;
const MAX_INGREDIENTS = 100;
// As much as an entry, so that each ingredient could also be logged by itself
const MAX_INGREDIENT_GRAMS = MAX_ENTRY_GRAMS;

/**
 * A food and its weight, or a line the recipe already has with its weight. The
 * second is there for a line whose food was deleted
 * (draft — Ivan to confirm).
 */
export class IngredientDto {
  @IsOptional()
  @IsUUID('all', { message: '$property must be an id' })
  foodId?: string | null;

  @IsOptional()
  @IsUUID('all', { message: '$property must be an id' })
  ingredientId?: string | null;

  // The two above are checked here, as this field is always there
  @HasExactlyOne('foodId', 'ingredientId')
  @IsDecimal(TYPED_PLACES)
  @IsBetween(MIN_GRAMS, MAX_INGREDIENT_GRAMS)
  grams!: number;
}

export class SaveRecipeDto {
  @Trim()
  @IsName(MAX_NAME_LENGTH)
  name!: string;

  @IsDecimal(TYPED_PLACES)
  @IsBetween(MIN_SERVINGS, MAX_SERVINGS)
  servings!: number;

  @IsOptional()
  @IsDecimal(TYPED_PLACES)
  @IsBetween(MIN_GRAMS, MAX_COOKED_GRAMS)
  cookedGrams?: number | null;

  @IsNestedList(() => IngredientDto, MAX_INGREDIENTS, MIN_INGREDIENTS)
  ingredients!: IngredientDto[];
}
