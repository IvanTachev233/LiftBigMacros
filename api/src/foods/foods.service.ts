import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { RecipeIngredient } from '../recipes/recipe-ingredient.entity';
import type { SaveFoodDto } from './food.dto';
import {
  nutrientsForGrams,
  nutrientsPer100g,
  type Nutrients,
} from './nutrients';
import { valuesForGrams, valuesPer100g, type Values } from './nutrition';
import { OwnFoodServing } from './own-food-serving.entity';
import { OwnFood } from './own-food.entity';

/** Only those with a value: left out is unknown, and so is all of it */
export interface WithNutrients {
  nutrients?: Nutrients;
}

/** A food as the API answers it */
export interface FoodView {
  id: string;
  name: string;
  /** As the user typed the values */
  nutrition: { grams: number } & Values & WithNutrients;
  /** To six decimal places, for working out an amount before logging it */
  per100g: Values & WithNutrients;
  /** Without nutrients, as a list of foods is long enough: per100g has them */
  servings: ({ id: string; name: string; grams: number } & Values)[];
}

// How many foods the recent and frequent lists hold, and how many of the
// user's last logged foods they are made from. The second keeps the lists as
// quick after years of logging, and frequent foods current: at a dozen foods a
// day it is about three months. (both: draft — Ivan to confirm)
const LIST_LENGTH = 20;
const LAST_LOGGED = 1000;

// Recent is by when the food was added to the log, not by the day it was
// added to; of foods used as often, the last used comes first
// (draft — Ivan to confirm)
const ORDER = {
  recent: 'MAX("createdAt") DESC',
  frequent: 'COUNT(*) DESC, MAX("createdAt") DESC',
};

export const noSuchFood = () => new NotFoundException('There is no such food');

@Injectable()
export class FoodsService {
  constructor(
    @InjectRepository(OwnFood)
    private readonly foods: Repository<OwnFood>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  async list(userId: string): Promise<FoodView[]> {
    const foods = await this.foods
      .createQueryBuilder('food')
      .leftJoinAndSelect('food.servings', 'serving')
      .where('food.userId = :userId', { userId })
      .orderBy('LOWER(food.name)')
      .addOrderBy('food.id')
      .addOrderBy('serving.position')
      .getMany();
    return foods.map(toView);
  }

  /** The foods logged last, or most often, of the user's last entries */
  async lastLogged(
    userId: string,
    order: keyof typeof ORDER,
  ): Promise<FoodView[]> {
    const rows: { id: string }[] = await this.dataSource.query(
      `SELECT "foodId" AS "id"
       FROM (
         SELECT "foodId", "createdAt" FROM "log_entry"
         WHERE "userId" = $1 AND "foodId" IS NOT NULL
         ORDER BY "createdAt" DESC
         LIMIT ${LAST_LOGGED}
       ) "last"
       GROUP BY "foodId"
       ORDER BY ${ORDER[order]}, "foodId"
       LIMIT ${LIST_LENGTH}`,
      [userId],
    );
    return this.inOrder(
      userId,
      rows.map(({ id }) => id),
    );
  }

  /** The user's foods with these ids, in their order, without any that is gone */
  async inOrder(userId: string, ids: readonly string[]): Promise<FoodView[]> {
    const foods = await this.foods.find({
      where: { userId, id: In(ids) },
      relations: { servings: true },
      order: { servings: { position: 'ASC' } },
    });
    const byId = new Map(foods.map((food) => [food.id, food]));
    return ids.flatMap((id) => {
      const food = byId.get(id);
      return food ? [toView(food)] : [];
    });
  }

  get(userId: string, id: string): Promise<FoodView> {
    return read(this.dataSource.manager, userId, id);
  }

  create(userId: string, dto: SaveFoodDto): Promise<FoodView> {
    return this.dataSource.transaction(async (manager) => {
      const id = await addFood(manager, userId, dto);
      return read(manager, userId, id);
    });
  }

  /**
   * Puts the name, values and servings in place of the ones the food had, and
   * the name and values in the recipes that use it
   */
  replace(userId: string, id: string, dto: SaveFoodDto): Promise<FoodView> {
    return this.dataSource.transaction(async (manager) => {
      // The update locks the row until the end, so that another change, or an
      // entry being logged from this food, comes before all of this or after
      const columns = columnsOf(dto);
      const { affected } = await manager.update(
        OwnFood,
        { id, userId },
        columns,
      );
      if (!affected) throw noSuchFood();
      // The food is the user's, or the update would have found none
      await manager.update(RecipeIngredient, { foodId: id }, foodCopy(columns));
      await manager.delete(OwnFoodServing, { foodId: id });
      await addServings(manager, id, dto);
      return read(manager, userId, id);
    });
  }

  async delete(userId: string, id: string): Promise<void> {
    const { affected } = await this.foods.delete({ id, userId });
    if (!affected) throw noSuchFood();
  }
}

/**
 * Adds a food with its servings and answers its id. `exportName` is only for one
 * that comes from an import: its name there.
 */
export async function addFood(
  manager: EntityManager,
  userId: string,
  dto: SaveFoodDto,
  exportName: string | null = null,
): Promise<string> {
  const { id } = await manager.save(OwnFood, {
    userId,
    exportName,
    ...columnsOf(dto),
  });
  await addServings(manager, id, dto);
  return id;
}

function columnsOf({ name, nutrition }: SaveFoodDto) {
  const { grams, nutrients, ...typed } = nutrition;
  const per100g = valuesPer100g(typed, grams);
  return {
    name,
    enteredGrams: grams,
    kcalPer100g: per100g.kcal,
    proteinPer100g: per100g.proteinG,
    fatPer100g: per100g.fatG,
    carbsPer100g: per100g.carbsG,
    nutrientsPer100g: nutrientsPer100g(nutrients, grams),
  };
}

async function addServings(
  manager: EntityManager,
  foodId: string,
  { servings }: SaveFoodDto,
): Promise<void> {
  if (!servings?.length) return;
  await manager.insert(
    OwnFoodServing,
    servings.map(({ name, grams }, position) => ({
      foodId,
      position,
      name,
      grams,
    })),
  );
}

async function read(
  manager: EntityManager,
  userId: string,
  id: string,
): Promise<FoodView> {
  const food = await manager.findOne(OwnFood, {
    where: { id, userId },
    relations: { servings: true },
    order: { servings: { position: 'ASC' } },
  });
  if (!food) throw noSuchFood();
  return toView(food);
}

export type Per100gColumns = Pick<
  OwnFood,
  | 'kcalPer100g'
  | 'proteinPer100g'
  | 'fatPer100g'
  | 'carbsPer100g'
  | 'nutrientsPer100g'
>;

/** What an entry or a recipe copies from a food, or from such a copy */
export const foodCopy = (food: Pick<OwnFood, 'name'> & Per100gColumns) => ({
  name: food.name,
  kcalPer100g: food.kcalPer100g,
  proteinPer100g: food.proteinPer100g,
  fatPer100g: food.fatPer100g,
  carbsPer100g: food.carbsPer100g,
  nutrientsPer100g: food.nutrientsPer100g,
});

/** The calories and macros per 100 g of a food, or of a copy of one */
export function per100gOf(row: Per100gColumns): Values {
  return {
    kcal: row.kcalPer100g,
    proteinG: row.proteinPer100g,
    fatG: row.fatPer100g,
    carbsG: row.carbsPer100g,
  };
}

function toView(food: OwnFood): FoodView {
  const per100g = per100gOf(food);
  return {
    id: food.id,
    name: food.name,
    nutrition: {
      grams: food.enteredGrams,
      ...valuesForGrams(per100g, food.enteredGrams),
      nutrients: nutrientsForGrams(food.nutrientsPer100g, food.enteredGrams),
    },
    per100g: { ...per100g, nutrients: food.nutrientsPer100g ?? undefined },
    servings: food.servings.map(({ id, name, grams }) => ({
      id,
      name,
      grams,
      ...valuesForGrams(per100g, grams),
    })),
  };
}
