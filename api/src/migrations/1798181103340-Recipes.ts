import { MigrationInterface, QueryRunner } from 'typeorm';

export class Recipes1798181103340 implements MigrationInterface {
  name = 'Recipes1798181103340';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "log_entry" DROP CONSTRAINT "CHK_6c3cf4641587d6158c945fb98f"`,
    );
    await queryRunner.query(
      `CREATE TABLE "recipe_ingredient" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "recipeId" uuid NOT NULL, "position" integer NOT NULL, "foodId" uuid, "name" character varying NOT NULL, "grams" numeric(6,1) NOT NULL, "kcalPer100g" numeric(10,6) NOT NULL, "proteinPer100g" numeric(10,6) NOT NULL, "fatPer100g" numeric(10,6) NOT NULL, "carbsPer100g" numeric(10,6) NOT NULL, CONSTRAINT "PK_a13ac3f2cebdd703ac557c5377c" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_1ad3257a7350c39854071fba21" ON "recipe_ingredient" ("recipeId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_111c597b13c09a0cfa73891209" ON "recipe_ingredient" ("foodId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "recipe" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "userId" uuid NOT NULL, "name" character varying NOT NULL, "servings" numeric(4,1) NOT NULL, "cookedGrams" numeric(6,1), CONSTRAINT "PK_e365a2fedf57238d970e07825ca" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_fe30fdc515f6c94d39cd4bbfa7" ON "recipe" ("userId") `,
    );
    await queryRunner.query(`ALTER TABLE "log_entry" ADD "recipeId" uuid`);
    await queryRunner.query(
      `ALTER TABLE "log_entry" ADD "recipeServings" numeric(4,1)`,
    );
    await queryRunner.query(
      `ALTER TABLE "log_entry" ADD "recipeCookedGrams" numeric(6,1)`,
    );
    await queryRunner.query(
      `ALTER TABLE "log_entry" ADD "recipeKcal" numeric(9,1)`,
    );
    await queryRunner.query(
      `ALTER TABLE "log_entry" ADD "recipeProteinG" numeric(9,1)`,
    );
    await queryRunner.query(
      `ALTER TABLE "log_entry" ADD "recipeFatG" numeric(9,1)`,
    );
    await queryRunner.query(
      `ALTER TABLE "log_entry" ADD "recipeCarbsG" numeric(9,1)`,
    );
    await queryRunner.query(
      `ALTER TYPE "public"."log_entry_kind_enum" RENAME TO "log_entry_kind_enum_old"`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."log_entry_kind_enum" AS ENUM('FOOD', 'QUICK_ADD', 'RECIPE')`,
    );
    await queryRunner.query(
      `ALTER TABLE "log_entry" ALTER COLUMN "kind" TYPE "public"."log_entry_kind_enum" USING "kind"::"text"::"public"."log_entry_kind_enum"`,
    );
    await queryRunner.query(`DROP TYPE "public"."log_entry_kind_enum_old"`);
    await queryRunner.query(
      `CREATE INDEX "IDX_2772100642c958f60d5ce0bbe5" ON "log_entry" ("recipeId") `,
    );
    await queryRunner.query(
      `ALTER TABLE "log_entry" ADD CONSTRAINT "CHK_3c08cfd0c6ebf5822c93f2bdc2" CHECK (("kind" = 'FOOD' AND num_nulls("name", "grams", "kcalPer100g", "proteinPer100g", "fatPer100g", "carbsPer100g", "proteinG", "fatG", "carbsG") = 0 AND num_nulls("servingName", "servingGrams", "servingCount") IN (0, 3) AND num_nonnulls("recipeId", "recipeServings", "recipeCookedGrams", "recipeKcal", "recipeProteinG", "recipeFatG", "recipeCarbsG") = 0) OR ("kind" = 'QUICK_ADD' AND num_nonnulls("foodId", "grams", "servingName", "servingGrams", "servingCount", "kcalPer100g", "proteinPer100g", "fatPer100g", "carbsPer100g", "recipeId", "recipeServings", "recipeCookedGrams", "recipeKcal", "recipeProteinG", "recipeFatG", "recipeCarbsG") = 0) OR ("kind" = 'RECIPE' AND num_nulls("name", "recipeServings", "recipeKcal", "recipeProteinG", "recipeFatG", "recipeCarbsG", "proteinG", "fatG", "carbsG") = 0 AND num_nonnulls("foodId", "servingName", "servingGrams", "kcalPer100g", "proteinPer100g", "fatPer100g", "carbsPer100g") = 0 AND num_nonnulls("servingCount", "grams") > 0 AND num_nulls("grams", "recipeCookedGrams") IN (0, 2)))`,
    );
    await queryRunner.query(
      `ALTER TABLE "recipe_ingredient" ADD CONSTRAINT "FK_1ad3257a7350c39854071fba211" FOREIGN KEY ("recipeId") REFERENCES "recipe"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "recipe_ingredient" ADD CONSTRAINT "FK_111c597b13c09a0cfa738912098" FOREIGN KEY ("foodId") REFERENCES "own_food"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "recipe" ADD CONSTRAINT "FK_fe30fdc515f6c94d39cd4bbfa76" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "log_entry" ADD CONSTRAINT "FK_2772100642c958f60d5ce0bbe5f" FOREIGN KEY ("recipeId") REFERENCES "recipe"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  // Entries of recipes can't be kept without this migration. While there are
  // any, the change of the kinds below fails and nothing is reverted: delete
  // them first if they really should go.
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "log_entry" DROP CONSTRAINT "FK_2772100642c958f60d5ce0bbe5f"`,
    );
    await queryRunner.query(
      `ALTER TABLE "recipe" DROP CONSTRAINT "FK_fe30fdc515f6c94d39cd4bbfa76"`,
    );
    await queryRunner.query(
      `ALTER TABLE "recipe_ingredient" DROP CONSTRAINT "FK_111c597b13c09a0cfa738912098"`,
    );
    await queryRunner.query(
      `ALTER TABLE "recipe_ingredient" DROP CONSTRAINT "FK_1ad3257a7350c39854071fba211"`,
    );
    await queryRunner.query(
      `ALTER TABLE "log_entry" DROP CONSTRAINT "CHK_3c08cfd0c6ebf5822c93f2bdc2"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_2772100642c958f60d5ce0bbe5"`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."log_entry_kind_enum_old" AS ENUM('FOOD', 'QUICK_ADD')`,
    );
    await queryRunner.query(
      `ALTER TABLE "log_entry" ALTER COLUMN "kind" TYPE "public"."log_entry_kind_enum_old" USING "kind"::"text"::"public"."log_entry_kind_enum_old"`,
    );
    await queryRunner.query(`DROP TYPE "public"."log_entry_kind_enum"`);
    await queryRunner.query(
      `ALTER TYPE "public"."log_entry_kind_enum_old" RENAME TO "log_entry_kind_enum"`,
    );
    await queryRunner.query(
      `ALTER TABLE "log_entry" DROP COLUMN "recipeCarbsG"`,
    );
    await queryRunner.query(`ALTER TABLE "log_entry" DROP COLUMN "recipeFatG"`);
    await queryRunner.query(
      `ALTER TABLE "log_entry" DROP COLUMN "recipeProteinG"`,
    );
    await queryRunner.query(`ALTER TABLE "log_entry" DROP COLUMN "recipeKcal"`);
    await queryRunner.query(
      `ALTER TABLE "log_entry" DROP COLUMN "recipeCookedGrams"`,
    );
    await queryRunner.query(
      `ALTER TABLE "log_entry" DROP COLUMN "recipeServings"`,
    );
    await queryRunner.query(`ALTER TABLE "log_entry" DROP COLUMN "recipeId"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_fe30fdc515f6c94d39cd4bbfa7"`,
    );
    await queryRunner.query(`DROP TABLE "recipe"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_111c597b13c09a0cfa73891209"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_1ad3257a7350c39854071fba21"`,
    );
    await queryRunner.query(`DROP TABLE "recipe_ingredient"`);
    await queryRunner.query(
      `ALTER TABLE "log_entry" ADD CONSTRAINT "CHK_6c3cf4641587d6158c945fb98f" CHECK ((((kind = 'FOOD'::log_entry_kind_enum) AND (num_nulls(name, grams, "kcalPer100g", "proteinPer100g", "fatPer100g", "carbsPer100g", "proteinG", "fatG", "carbsG") = 0) AND (num_nulls("servingName", "servingGrams", "servingCount") = ANY (ARRAY[0, 3]))) OR ((kind = 'QUICK_ADD'::log_entry_kind_enum) AND (num_nonnulls("foodId", grams, "servingName", "servingGrams", "servingCount", "kcalPer100g", "proteinPer100g", "fatPer100g", "carbsPer100g") = 0))))`,
    );
  }
}
