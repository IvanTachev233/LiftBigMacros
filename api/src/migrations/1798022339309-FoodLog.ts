import { MigrationInterface, QueryRunner } from 'typeorm';

export class FoodLog1798022339309 implements MigrationInterface {
  name = 'FoodLog1798022339309';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "own_food_serving" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "foodId" uuid NOT NULL, "position" integer NOT NULL, "name" character varying NOT NULL, "grams" numeric(5,1) NOT NULL, CONSTRAINT "PK_57b904c6a277a82da7f25266e7a" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_dd972e0b1223f9821feff5c84f" ON "own_food_serving" ("foodId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "own_food" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "userId" uuid NOT NULL, "name" character varying NOT NULL, "enteredGrams" numeric(5,1) NOT NULL, "kcalPer100g" numeric(10,6) NOT NULL, "proteinPer100g" numeric(10,6) NOT NULL, "fatPer100g" numeric(10,6) NOT NULL, "carbsPer100g" numeric(10,6) NOT NULL, CONSTRAINT "PK_264a2721ee02c87630f8a6df9bf" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_ee0650602fcc38893a83e6c0ab" ON "own_food" ("userId") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."log_entry_kind_enum" AS ENUM('FOOD', 'QUICK_ADD')`,
    );
    await queryRunner.query(
      `CREATE TABLE "log_entry" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "userId" uuid NOT NULL, "date" date NOT NULL, "time" TIME NOT NULL, "kind" "public"."log_entry_kind_enum" NOT NULL, "name" character varying, "foodId" uuid, "grams" numeric(8,3), "servingName" character varying, "servingGrams" numeric(5,1), "servingCount" numeric(5,2), "kcalPer100g" numeric(10,6), "proteinPer100g" numeric(10,6), "fatPer100g" numeric(10,6), "carbsPer100g" numeric(10,6), "kcal" numeric(7,1) NOT NULL, "proteinG" numeric(7,1), "fatG" numeric(7,1), "carbsG" numeric(7,1), "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "CHK_6c3cf4641587d6158c945fb98f" CHECK (("kind" = 'FOOD' AND num_nulls("name", "grams", "kcalPer100g", "proteinPer100g", "fatPer100g", "carbsPer100g", "proteinG", "fatG", "carbsG") = 0 AND num_nulls("servingName", "servingGrams", "servingCount") IN (0, 3)) OR ("kind" = 'QUICK_ADD' AND num_nonnulls("foodId", "grams", "servingName", "servingGrams", "servingCount", "kcalPer100g", "proteinPer100g", "fatPer100g", "carbsPer100g") = 0)), CONSTRAINT "PK_45e2f8fa5e70dd60266d2f94d49" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_65ce70e5a6fc02057a7afa219e" ON "log_entry" ("foodId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_7407b7b2f3ef6c4cb54dd92cec" ON "log_entry" ("userId", "createdAt") WHERE "foodId" IS NOT NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_b12ed0fccb8320474cdebc05e8" ON "log_entry" ("userId", "date") `,
    );
    await queryRunner.query(
      `CREATE TABLE "log_day" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "userId" uuid NOT NULL, "date" date NOT NULL, "partlyLogged" boolean NOT NULL, CONSTRAINT "UQ_4944a7ac89a5adabbfc3b0568b1" UNIQUE ("userId", "date"), CONSTRAINT "PK_da44b3f569dcae3b0bba4f65d94" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "own_food_serving" ADD CONSTRAINT "FK_dd972e0b1223f9821feff5c84f7" FOREIGN KEY ("foodId") REFERENCES "own_food"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "own_food" ADD CONSTRAINT "FK_ee0650602fcc38893a83e6c0ab9" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "log_entry" ADD CONSTRAINT "FK_1e40c93ad0f32b59845fa0b66d4" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "log_entry" ADD CONSTRAINT "FK_65ce70e5a6fc02057a7afa219e9" FOREIGN KEY ("foodId") REFERENCES "own_food"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "log_day" ADD CONSTRAINT "FK_3e9a8e773e2e8464c1a9c92d184" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "log_day" DROP CONSTRAINT "FK_3e9a8e773e2e8464c1a9c92d184"`,
    );
    await queryRunner.query(
      `ALTER TABLE "log_entry" DROP CONSTRAINT "FK_65ce70e5a6fc02057a7afa219e9"`,
    );
    await queryRunner.query(
      `ALTER TABLE "log_entry" DROP CONSTRAINT "FK_1e40c93ad0f32b59845fa0b66d4"`,
    );
    await queryRunner.query(
      `ALTER TABLE "own_food" DROP CONSTRAINT "FK_ee0650602fcc38893a83e6c0ab9"`,
    );
    await queryRunner.query(
      `ALTER TABLE "own_food_serving" DROP CONSTRAINT "FK_dd972e0b1223f9821feff5c84f7"`,
    );
    await queryRunner.query(`DROP TABLE "log_day"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_b12ed0fccb8320474cdebc05e8"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_7407b7b2f3ef6c4cb54dd92cec"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_65ce70e5a6fc02057a7afa219e"`,
    );
    await queryRunner.query(`DROP TABLE "log_entry"`);
    await queryRunner.query(`DROP TYPE "public"."log_entry_kind_enum"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_ee0650602fcc38893a83e6c0ab"`,
    );
    await queryRunner.query(`DROP TABLE "own_food"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_dd972e0b1223f9821feff5c84f"`,
    );
    await queryRunner.query(`DROP TABLE "own_food_serving"`);
  }
}
