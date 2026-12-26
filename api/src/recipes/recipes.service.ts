import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { given } from '../common/has-exactly-one';
import {
  foodCopy,
  noSuchFood,
  per100gOf,
  type WithNutrients,
} from '../foods/foods.service';
import {
  nutrientsForGrams,
  nutrientsOfPart,
  sumOfNutrients,
  type NutrientName,
  type NutrientSums,
} from '../foods/nutrients';
import {
  sumOf,
  valuesForGrams,
  valuesOfPart,
  type Values,
} from '../foods/nutrition';
import { OwnFood } from '../foods/own-food.entity';
import { RecipeIngredient } from './recipe-ingredient.entity';
import type { IngredientDto, SaveRecipeDto } from './recipe.dto';
import { Recipe } from './recipe.entity';

/** A recipe as the API answers it */
export interface RecipeView {
  id: string;
  name: string;
  servings: number;
  cookedGrams: number | null;
  /** Without nutrients: only their sums are shown */
  ingredients: ({
    id: string;
    foodId: string | null;
    name: string;
    grams: number;
  } & Values)[];
  /** Of the whole recipe: what its ingredients add to a day one by one */
  totals: Values & WithNutrients;
  /** These two are for showing only: an entry is worked out from the totals */
  perServing: Values & WithNutrients;
  per100g: (Values & WithNutrients) | null;
  /**
   * The nutrients some ingredient has no value for: their sums above are "at
   * least". Left out when there are none
   */
  incompleteNutrients?: NutrientName[];
}

export const noSuchRecipe = () =>
  new NotFoundException('There is no such recipe');

/**
 * Locks are taken in one order: the recipe, its foods by id, its ingredients.
 * Changing or deleting a food locks the food and then every ingredient made
 * from it. A recipe that locked one of those first could end up waiting for
 * the food while the food waits for the recipe. Copying and undoing a copy
 * lock the foods first; `lockLinked` says why that is safe.
 */
@Injectable()
export class RecipesService {
  constructor(
    @InjectRepository(Recipe)
    private readonly recipes: Repository<Recipe>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  async list(userId: string): Promise<RecipeView[]> {
    const recipes = await this.recipes
      .createQueryBuilder('recipe')
      .leftJoinAndSelect('recipe.ingredients', 'ingredient')
      .where('recipe.userId = :userId', { userId })
      .orderBy('LOWER(recipe.name)')
      .addOrderBy('recipe.id')
      .addOrderBy('ingredient.position')
      .getMany();
    return recipes.map(toView);
  }

  get(userId: string, id: string): Promise<RecipeView> {
    return read(this.dataSource.manager, userId, id);
  }

  async create(userId: string, dto: SaveRecipeDto): Promise<RecipeView> {
    if (dto.ingredients.some(({ ingredientId }) => given(ingredientId))) {
      throw new BadRequestException(
        'A new recipe has no ingredients to keep: give each a foodId',
      );
    }
    return this.dataSource.transaction(async (manager) => {
      const { id } = await manager.save(Recipe, { userId, ...columnsOf(dto) });
      await putIngredients(manager, userId, id, dto.ingredients);
      return read(manager, userId, id);
    });
  }

  /** Puts everything in place of what the recipe had */
  replace(userId: string, id: string, dto: SaveRecipeDto): Promise<RecipeView> {
    return this.dataSource.transaction(async (manager) => {
      // The update locks the row until the end, so that another change, or an
      // entry being logged from this recipe, comes before all of this or after
      const { affected } = await manager.update(
        Recipe,
        { id, userId },
        columnsOf(dto),
      );
      if (!affected) throw noSuchRecipe();
      await putIngredients(manager, userId, id, dto.ingredients);
      return read(manager, userId, id);
    });
  }

  delete(userId: string, id: string): Promise<void> {
    return this.dataSource.transaction(async (manager) => {
      const recipe = await manager.findOne(Recipe, {
        where: { id, userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!recipe) throw noSuchRecipe();
      // Before the ingredients, which go with the recipe
      await lockFoods(manager, userId, id);
      await manager.delete(Recipe, { id, userId });
    });
  }
}

const columnsOf = ({ name, servings, cookedGrams }: SaveRecipeDto) => ({
  name,
  servings,
  cookedGrams: cookedGrams ?? null,
});

/**
 * The foods with these ids and those the recipe is made of now, locked against
 * a change until the end of the transaction
 */
function lockFoods(
  manager: EntityManager,
  userId: string,
  recipeId: string,
  foodIds: string[] = [],
): Promise<OwnFood[]> {
  return manager
    .createQueryBuilder(OwnFood, 'food')
    .setLock('pessimistic_read')
    .where('food.userId = :userId', { userId })
    .andWhere(
      `(food.id = ANY(:foodIds) OR food.id IN (
        SELECT "foodId" FROM "recipe_ingredient" WHERE "recipeId" = :recipeId
      ))`,
      { foodIds, recipeId },
    )
    .orderBy('food.id')
    .getMany();
}

/** The recipe itself is locked, or new, and the user's */
async function putIngredients(
  manager: EntityManager,
  userId: string,
  recipeId: string,
  ingredients: IngredientDto[],
): Promise<void> {
  const foodIds = ingredients.flatMap(({ foodId }) => foodId ?? []);
  const foods = byId(await lockFoods(manager, userId, recipeId, foodIds));
  // Read only now, so that a food changed or deleted while this waited for its
  // lock has already changed its lines
  const current = byId(await manager.findBy(RecipeIngredient, { recipeId }));
  const rows = ingredients.map((ingredient, position) => ({
    recipeId,
    position,
    grams: ingredient.grams,
    ...sourceOf(ingredient, foods, current),
  }));
  await manager.delete(RecipeIngredient, { recipeId });
  await manager.insert(RecipeIngredient, rows);
}

/** The food of a line, or the line's own copy once its food is deleted */
function sourceOf(
  { foodId, ingredientId }: IngredientDto,
  foods: ById<OwnFood>,
  current: ById<RecipeIngredient>,
) {
  const kept = current(ingredientId);
  if (given(ingredientId) && !kept) {
    throw new NotFoundException('This recipe has no such ingredient');
  }
  const food = foods(kept ? kept.foodId : foodId);
  if (food) return { foodId: food.id, ...foodCopy(food) };
  if (kept) return { foodId: null, ...foodCopy(kept) };
  throw noSuchFood();
}

type ById<Row> = (id: string | null | undefined) => Row | undefined;

function byId<Row extends { id: string }>(rows: Row[]): ById<Row> {
  const map = new Map(rows.map((row) => [row.id, row]));
  // An id can be sent in capitals; Postgres answers it in small letters
  return (id) => map.get(id?.toLowerCase() ?? '');
}

async function read(
  manager: EntityManager,
  userId: string,
  id: string,
): Promise<RecipeView> {
  const recipe = await manager.findOne(Recipe, {
    where: { id, userId },
    relations: { ingredients: true },
    order: { ingredients: { position: 'ASC' } },
  });
  if (!recipe) throw noSuchRecipe();
  return toView(recipe);
}

const valuesOf = (ingredient: RecipeIngredient) =>
  valuesForGrams(per100gOf(ingredient), ingredient.grams);

/**
 * The values of a whole recipe: the sum of those its ingredients show, as a
 * day's are (draft — Ivan to confirm)
 */
export const totalsOf = (ingredients: RecipeIngredient[]): Values =>
  sumOf(ingredients.map(valuesOf));

/** Its nutrients, summed in the same way; null when no ingredient has any */
export const nutrientTotalsOf = (
  ingredients: RecipeIngredient[],
): NutrientSums | null =>
  sumOfNutrients(
    ingredients.map(({ nutrientsPer100g, grams }) =>
      nutrientsForGrams(nutrientsPer100g, grams),
    ),
  );

/** As answered: left out when no sum is incomplete */
export const incompleteOf = (
  sums: NutrientSums | null,
): NutrientName[] | undefined =>
  sums?.incomplete.length ? sums.incomplete : undefined;

function toView(recipe: Recipe): RecipeView {
  const { id, name, servings, cookedGrams, ingredients } = recipe;
  const totals = totalsOf(ingredients);
  const sums = nutrientTotalsOf(ingredients);
  const partOf = (part: number, whole: number) => ({
    ...valuesOfPart(totals, part, whole),
    nutrients: nutrientsOfPart(sums?.nutrients, part, whole),
  });
  return {
    id,
    name,
    servings,
    cookedGrams,
    ingredients: ingredients.map((ingredient) => ({
      id: ingredient.id,
      foodId: ingredient.foodId,
      name: ingredient.name,
      grams: ingredient.grams,
      ...valuesOf(ingredient),
    })),
    totals: { ...totals, nutrients: sums?.nutrients },
    perServing: partOf(1, servings),
    per100g: cookedGrams === null ? null : partOf(100, cookedGrams),
    incompleteNutrients: incompleteOf(sums),
  };
}
