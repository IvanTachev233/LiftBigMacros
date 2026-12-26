import { MigrationInterface, QueryRunner } from 'typeorm';

export class Nutrients1798266794188 implements MigrationInterface {
  name = 'Nutrients1798266794188';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "log_entry" DROP CONSTRAINT "CHK_3c08cfd0c6ebf5822c93f2bdc2"`,
    );
    await queryRunner.query(
      `ALTER TABLE "own_food" ADD "nutrientsPer100g" jsonb`,
    );
    await queryRunner.query(
      `ALTER TABLE "recipe_ingredient" ADD "nutrientsPer100g" jsonb`,
    );
    await queryRunner.query(
      `ALTER TABLE "log_entry" ADD "nutrientsPer100g" jsonb`,
    );
    await queryRunner.query(
      `ALTER TABLE "log_entry" ADD "recipeNutrients" jsonb`,
    );
    await queryRunner.query(
      `ALTER TABLE "log_entry" ADD CONSTRAINT "CHK_d63cea037a52a010396c283d94" CHECK (("kind" = 'FOOD' AND num_nulls("name", "grams", "kcalPer100g", "proteinPer100g", "fatPer100g", "carbsPer100g", "proteinG", "fatG", "carbsG") = 0 AND num_nulls("servingName", "servingGrams", "servingCount") IN (0, 3) AND num_nonnulls("recipeId", "recipeServings", "recipeCookedGrams", "recipeKcal", "recipeProteinG", "recipeFatG", "recipeCarbsG", "recipeNutrients") = 0) OR ("kind" = 'QUICK_ADD' AND num_nonnulls("foodId", "grams", "servingName", "servingGrams", "servingCount", "kcalPer100g", "proteinPer100g", "fatPer100g", "carbsPer100g", "nutrientsPer100g", "recipeId", "recipeServings", "recipeCookedGrams", "recipeKcal", "recipeProteinG", "recipeFatG", "recipeCarbsG", "recipeNutrients") = 0) OR ("kind" = 'RECIPE' AND num_nulls("name", "recipeServings", "recipeKcal", "recipeProteinG", "recipeFatG", "recipeCarbsG", "proteinG", "fatG", "carbsG") = 0 AND num_nonnulls("foodId", "servingName", "servingGrams", "kcalPer100g", "proteinPer100g", "fatPer100g", "carbsPer100g", "nutrientsPer100g") = 0 AND num_nonnulls("servingCount", "grams") > 0 AND num_nulls("grams", "recipeCookedGrams") IN (0, 2)))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "log_entry" DROP CONSTRAINT "CHK_d63cea037a52a010396c283d94"`,
    );
    await queryRunner.query(
      `ALTER TABLE "log_entry" DROP COLUMN "recipeNutrients"`,
    );
    await queryRunner.query(
      `ALTER TABLE "log_entry" DROP COLUMN "nutrientsPer100g"`,
    );
    await queryRunner.query(
      `ALTER TABLE "recipe_ingredient" DROP COLUMN "nutrientsPer100g"`,
    );
    await queryRunner.query(
      `ALTER TABLE "own_food" DROP COLUMN "nutrientsPer100g"`,
    );
    await queryRunner.query(
      `ALTER TABLE "log_entry" ADD CONSTRAINT "CHK_3c08cfd0c6ebf5822c93f2bdc2" CHECK ((((kind = 'FOOD'::log_entry_kind_enum) AND (num_nulls(name, grams, "kcalPer100g", "proteinPer100g", "fatPer100g", "carbsPer100g", "proteinG", "fatG", "carbsG") = 0) AND (num_nulls("servingName", "servingGrams", "servingCount") = ANY (ARRAY[0, 3])) AND (num_nonnulls("recipeId", "recipeServings", "recipeCookedGrams", "recipeKcal", "recipeProteinG", "recipeFatG", "recipeCarbsG") = 0)) OR ((kind = 'QUICK_ADD'::log_entry_kind_enum) AND (num_nonnulls("foodId", grams, "servingName", "servingGrams", "servingCount", "kcalPer100g", "proteinPer100g", "fatPer100g", "carbsPer100g", "recipeId", "recipeServings", "recipeCookedGrams", "recipeKcal", "recipeProteinG", "recipeFatG", "recipeCarbsG") = 0)) OR ((kind = 'RECIPE'::log_entry_kind_enum) AND (num_nulls(name, "recipeServings", "recipeKcal", "recipeProteinG", "recipeFatG", "recipeCarbsG", "proteinG", "fatG", "carbsG") = 0) AND (num_nonnulls("foodId", "servingName", "servingGrams", "kcalPer100g", "proteinPer100g", "fatPer100g", "carbsPer100g") = 0) AND (num_nonnulls("servingCount", grams) > 0) AND (num_nulls(grams, "recipeCookedGrams") = ANY (ARRAY[0, 2])))))`,
    );
  }
}
