import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import type { CalendarDate } from '../expenditure/day';
import {
  foodCopy,
  noSuchFood,
  per100gOf,
  type Per100gColumns,
  type WithNutrients,
} from '../foods/foods.service';
import {
  nutrientsForGrams,
  nutrientsOfPart,
  type NutrientName,
} from '../foods/nutrients';
import {
  roundTo,
  sumOf,
  valuesForGrams,
  valuesOfPart,
  type PartialValues,
  type Values,
} from '../foods/nutrition';
import { OwnFoodServing } from '../foods/own-food-serving.entity';
import { OwnFood } from '../foods/own-food.entity';
import { RecipeIngredient } from '../recipes/recipe-ingredient.entity';
import { Recipe } from '../recipes/recipe.entity';
import {
  incompleteOf,
  noSuchRecipe,
  nutrientTotalsOf,
  totalsOf,
} from '../recipes/recipes.service';
import { LogDay } from './log-day.entity';
import {
  MAX_ENTRY_GRAMS,
  MAX_QUICK_ADD_KCAL,
  MAX_QUICK_ADD_MACRO,
  type ChangeEntryDto,
  type LogFoodDto,
  type LogQuickAddDto,
  type LogRecipeDto,
  type QuickAddDto,
} from './log-entry.dto';
import { LogEntry, LogEntryKind } from './log-entry.entity';

/** An entry as the API answers it */
export interface EntryView extends PartialValues, WithNutrients {
  id: string;
  date: CalendarDate;
  time: string;
  kind: LogEntryKind;
  name: string | null;
  foodId: string | null;
  grams: number | null;
  serving: { name: string; grams: number; count: number } | null;
  recipeId: string | null;
  /** The recipe as it was when it was logged, and how much of it */
  recipe: {
    servings: number;
    cookedGrams: number | null;
    /** How many were logged; null when it was weighed */
    servingCount: number | null;
  } | null;
  /** Of a recipe: the nutrients that are "at least", as RecipeView has them */
  incompleteNutrients?: NutrientName[];
}

export interface DayView {
  date: CalendarDate;
  partlyLogged: boolean;
  totals: Values;
  entries: EntryView[];
}

// An entry's copy of a whole recipe
type RecipeCopy = Pick<LogEntry, 'recipeCookedGrams'> & {
  [
    Column in
      | 'recipeServings'
      | 'recipeKcal'
      | 'recipeProteinG'
      | 'recipeFatG'
      | 'recipeCarbsG'
  ]: number;
};

@Injectable()
export class FoodLogService {
  constructor(
    @InjectRepository(LogEntry)
    private readonly entries: Repository<LogEntry>,
    @InjectRepository(LogDay)
    private readonly days: Repository<LogDay>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  async day(userId: string, date: CalendarDate): Promise<DayView> {
    const entries = await this.entries.find({
      where: { userId, date },
      // Those of the same time in the order they were added
      // (draft — Ivan to confirm)
      order: { time: 'ASC', createdAt: 'ASC', id: 'ASC' },
    });
    const marked = await this.days.existsBy({
      userId,
      date,
      partlyLogged: true,
    });
    return {
      date,
      partlyLogged: marked,
      totals: sumOf(entries),
      entries: entries.map(toView),
    };
  }

  /** Any day can be marked, one without entries too (draft — Ivan to confirm) */
  async markPartlyLogged(
    userId: string,
    date: CalendarDate,
    partlyLogged: boolean,
  ): Promise<Pick<DayView, 'date' | 'partlyLogged'>> {
    // One statement, so that two requests at once can't both insert
    await this.days.upsert({ userId, date, partlyLogged }, ['userId', 'date']);
    return { date, partlyLogged };
  }

  logFood(userId: string, dto: LogFoodDto): Promise<EntryView> {
    return this.dataSource.transaction(async (manager) => {
      // Locked until the entry is in, so that a change of the food comes
      // before all of this or after it, and the values and serving match
      const food = await manager.findOne(OwnFood, {
        where: { id: dto.foodId, userId },
        lock: { mode: 'pessimistic_read' },
      });
      if (!food) throw noSuchFood();
      const copy = foodCopy(food);
      return this.add(manager, {
        userId,
        date: dto.date,
        time: dto.time,
        kind: LogEntryKind.FOOD,
        foodId: food.id,
        ...copy,
        ...(await this.amountOf(manager, userId, dto, copy)),
      });
    });
  }

  logRecipe(userId: string, dto: LogRecipeDto): Promise<EntryView> {
    return this.dataSource.transaction(async (manager) => {
      // Locked as a food is, and before its ingredients are read: a change of
      // the recipe locks it first too
      const recipe = await manager.findOne(Recipe, {
        where: { id: dto.recipeId, userId },
        lock: { mode: 'pessimistic_read' },
      });
      if (!recipe) throw noSuchRecipe();
      const ingredients = await manager.findBy(RecipeIngredient, {
        recipeId: recipe.id,
      });
      const totals = totalsOf(ingredients);
      const copy: RecipeCopy = {
        recipeServings: recipe.servings,
        recipeCookedGrams: recipe.cookedGrams,
        recipeKcal: totals.kcal,
        recipeProteinG: totals.proteinG,
        recipeFatG: totals.fatG,
        recipeCarbsG: totals.carbsG,
      };
      return this.add(manager, {
        userId,
        date: dto.date,
        time: dto.time,
        kind: LogEntryKind.RECIPE,
        name: recipe.name,
        recipeId: recipe.id,
        recipeNutrients: nutrientTotalsOf(ingredients),
        ...copy,
        ...recipeAmount(copy, dto),
      });
    });
  }

  quickAdd(userId: string, dto: LogQuickAddDto): Promise<EntryView> {
    return this.add(this.dataSource.manager, {
      userId,
      date: dto.date,
      time: dto.time,
      kind: LogEntryKind.QUICK_ADD,
      ...quickAddColumns(dto),
    });
  }

  change(userId: string, id: string, dto: ChangeEntryDto): Promise<EntryView> {
    return this.dataSource.transaction(async (manager) => {
      const entry = await manager.findOne(LogEntry, {
        where: { id, userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!entry) throw noSuchEntry();
      const changes = { ...changedAmount(entry, dto) };
      if (dto.time !== undefined) changes.time = dto.time;
      if (Object.keys(changes).length > 0) {
        await manager.update(LogEntry, { id, userId }, changes);
      }
      return toView({ ...entry, ...changes });
    });
  }

  async delete(userId: string, id: string): Promise<void> {
    const { affected } = await this.entries.delete({ id, userId });
    if (!affected) throw noSuchEntry();
  }

  private async amountOf(
    manager: EntityManager,
    userId: string,
    { foodId, grams, servingId, servingCount }: LogFoodDto,
    copy: Per100gColumns,
  ) {
    // The DTO let through one of the two
    if (grams != null) return weighed(copy, grams);
    const serving = await manager.findOneBy(OwnFoodServing, {
      id: servingId!,
      food: { id: foodId, userId },
    });
    if (!serving) {
      throw new NotFoundException('This food has no such serving');
    }
    return served(copy, serving.name, serving.grams, servingCount!);
  }

  private async add(
    manager: EntityManager,
    columns: Partial<LogEntry> & Pick<LogEntry, 'userId'>,
  ): Promise<EntryView> {
    const { id } = await manager.save(LogEntry, columns);
    const { userId } = columns;
    return toView(await manager.findOneByOrFail(LogEntry, { id, userId }));
  }
}

export const noSuchEntry = () =>
  new NotFoundException('There is no such entry');

function weighed(copy: Per100gColumns, grams: number) {
  return {
    grams,
    servingName: null,
    servingGrams: null,
    servingCount: null,
    ...valuesForGrams(per100gOf(copy), grams),
  };
}

// To three decimal places. A serving's weight times its count never has more. A
// part of a recipe can have more, but its weight is only for showing
function knownWeight(grams: number): number {
  const weight = roundTo(grams, 3);
  if (weight > MAX_ENTRY_GRAMS) {
    throw new BadRequestException(`An entry is at most ${MAX_ENTRY_GRAMS} g`);
  }
  return weight;
}

function served(
  copy: Per100gColumns,
  servingName: string,
  servingGrams: number,
  servingCount: number,
) {
  return {
    ...weighed(copy, knownWeight(servingGrams * servingCount)),
    servingName,
    servingGrams,
    servingCount,
  };
}

/**
 * A part of a recipe, by grams or else by servings. Worked out from the whole
 * recipe: its values per serving or per 100 g are already rounded. An entry can
 * go from one to the other (draft — Ivan to confirm).
 */
function recipeAmount(
  copy: RecipeCopy,
  { grams, servingCount }: Pick<LogRecipeDto, 'grams' | 'servingCount'>,
) {
  const { recipeServings, recipeCookedGrams } = copy;
  if (grams != null) {
    if (recipeCookedGrams === null) {
      throw new BadRequestException(
        'This recipe has no cooked weight, so it can only be logged by servings',
      );
    }
    return {
      grams,
      servingCount: null,
      ...recipePart(copy, grams, recipeCookedGrams),
    };
  }
  // The DTO let through one of the two
  const count = servingCount!;
  return {
    grams:
      recipeCookedGrams === null
        ? null
        : knownWeight((recipeCookedGrams * count) / recipeServings),
    servingCount: count,
    ...recipePart(copy, count, recipeServings),
  };
}

// At most what a quick add can have (draft — Ivan to confirm). A whole recipe can
// come to far more than one entry should, or than an entry's columns can hold
function recipePart(copy: RecipeCopy, part: number, whole: number): Values {
  const values = valuesOfPart(
    {
      kcal: copy.recipeKcal,
      proteinG: copy.recipeProteinG,
      fatG: copy.recipeFatG,
      carbsG: copy.recipeCarbsG,
    },
    part,
    whole,
  );
  const { kcal, proteinG, fatG, carbsG } = values;
  if (
    kcal > MAX_QUICK_ADD_KCAL ||
    Math.max(proteinG, fatG, carbsG) > MAX_QUICK_ADD_MACRO
  ) {
    throw new BadRequestException(
      `An entry of a recipe is at most ${MAX_QUICK_ADD_KCAL} kcal and ${MAX_QUICK_ADD_MACRO} g of each macro`,
    );
  }
  return values;
}

function quickAddColumns(dto: QuickAddDto) {
  return {
    name: dto.name ?? null,
    kcal: dto.kcal,
    proteinG: dto.proteinG ?? null,
    fatG: dto.fatG ?? null,
    carbsG: dto.carbsG ?? null,
  };
}

/**
 * The columns another amount changes, worked out from the entry's own copy:
 * the food or recipe may have changed since, or be gone.
 */
function changedAmount(
  entry: LogEntry,
  { grams, servingCount, quickAdd }: ChangeEntryDto,
): Partial<LogEntry> {
  if (entry.kind === LogEntryKind.QUICK_ADD) {
    if (grams !== undefined || servingCount !== undefined) {
      throw new BadRequestException('A quick add has no weight or servings');
    }
    // All of it, the name too (draft — Ivan to confirm)
    return quickAdd ? quickAddColumns(quickAdd) : {};
  }
  if (quickAdd) {
    throw new BadRequestException('This entry is not a quick add');
  }
  if (entry.kind === LogEntryKind.RECIPE) {
    if (grams === undefined && servingCount === undefined) return {};
    // It always has the copy: a check on the table sees to it
    return recipeAmount(entry as RecipeCopy, { grams, servingCount });
  }
  // A food's entry always has its values per 100 g, by the same check
  const copy = entry as Per100gColumns;
  // No longer a number of servings (draft — Ivan to confirm)
  if (grams !== undefined) return weighed(copy, grams);
  if (servingCount === undefined) return {};
  if (entry.servingName === null || entry.servingGrams === null) {
    throw new BadRequestException('This entry was not logged by servings');
  }
  return served(copy, entry.servingName, entry.servingGrams, servingCount);
}

/**
 * The nutrients of the entry's amount, worked out from its own copy each time,
 * so that another amount changes them too
 */
export function nutrientsOf(
  entry: LogEntry,
): Pick<EntryView, 'nutrients' | 'incompleteNutrients'> {
  const { grams, servingCount, recipeNutrients } = entry;
  if (!recipeNutrients) {
    // An entry with a copy of a food always has its weight
    return { nutrients: nutrientsForGrams(entry.nutrientsPer100g, grams!) };
  }
  // As recipeAmount: by servings, or else by the cooked weight
  const [part, whole] =
    servingCount === null
      ? [grams!, entry.recipeCookedGrams!]
      : [servingCount, entry.recipeServings!];
  return {
    nutrients: nutrientsOfPart(recipeNutrients.nutrients, part, whole),
    incompleteNutrients: incompleteOf(recipeNutrients),
  };
}

function toView(entry: LogEntry): EntryView {
  const { servingName, servingGrams, servingCount, recipeServings } = entry;
  return {
    id: entry.id,
    date: entry.date,
    time: entry.time,
    kind: entry.kind,
    name: entry.name,
    foodId: entry.foodId,
    grams: entry.grams,
    serving:
      servingName !== null && servingGrams !== null && servingCount !== null
        ? { name: servingName, grams: servingGrams, count: servingCount }
        : null,
    recipeId: entry.recipeId,
    recipe:
      recipeServings !== null
        ? {
            servings: recipeServings,
            cookedGrams: entry.recipeCookedGrams,
            servingCount,
          }
        : null,
    kcal: entry.kcal,
    proteinG: entry.proteinG,
    fatG: entry.fatG,
    carbsG: entry.carbsG,
    ...nutrientsOf(entry),
  };
}
