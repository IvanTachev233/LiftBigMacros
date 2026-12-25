import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { User } from '../auth/user.entity';
import { addFood } from '../foods/foods.service';
import { OwnFood } from '../foods/own-food.entity';
import { readCustomFoods, type ExportFood } from './custom-foods-reader';
import { ExportLayoutError } from './export-sheet';
import { planFoodImport, type LeftOutFood } from './food-import-plan';

/**
 * An import as the API answers it: names in the file's order, as the file has
 * them but with a capital first letter (draft — Ivan to confirm)
 */
export interface FoodImportView {
  added: string[];
  /**
   * Those of `added` that are recipes the user never weighed. Their weight is
   * that of the ingredients before cooking, which the user may want to correct
   */
  weightFromIngredients: string[];
  alreadyThere: string[];
  leftOut: LeftOutFood[];
}

@Injectable()
export class FoodImportService {
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  /**
   * All or nothing. A food the user has is left as it is, also one that was
   * imported and not changed since (draft — Ivan to confirm)
   */
  async import(userId: string, file: Buffer): Promise<FoodImportView> {
    const foods = await read(file);
    return this.dataSource.transaction(async (manager) => {
      // Another import by this user waits here until this one is saved, and
      // then finds its foods. Nothing else has to wait but a change of the
      // account itself
      await manager.findOne(User, {
        select: { id: true },
        where: { id: userId },
        lock: { mode: 'for_no_key_update' },
      });
      const { toAdd, alreadyThere, leftOut } = planFoodImport(
        foods,
        await ownNames(manager, userId),
      );
      for (const { exportName, food } of toAdd) {
        await addFood(manager, userId, food, exportName);
      }
      const names = (foods: typeof toAdd) => foods.map(({ food }) => food.name);
      return {
        added: names(toAdd),
        weightFromIngredients: names(
          toAdd.filter((added) => added.weightFromIngredients),
        ),
        alreadyThere,
        leftOut,
      };
    });
  }
}

async function read(file: Buffer): Promise<ExportFood[]> {
  try {
    return await readCustomFoods(file);
  } catch (error) {
    if (!(error instanceof ExportLayoutError)) throw error;
    // To the user only: the message can repeat a cell of the file, and Nest
    // logs no 400
    throw new BadRequestException(error.message);
  }
}

/**
 * What the user's foods are called, and what they were called in the export.
 * A deleted food is in neither, so an import adds it again
 * (draft — Ivan to confirm)
 */
async function ownNames(
  manager: EntityManager,
  userId: string,
): Promise<string[]> {
  const foods = await manager.find(OwnFood, {
    select: { name: true, exportName: true },
    where: { userId },
  });
  return foods.flatMap(({ name, exportName }) =>
    exportName === null ? [name] : [name, exportName],
  );
}
