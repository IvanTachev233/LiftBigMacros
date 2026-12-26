import { MigrationInterface, QueryRunner } from 'typeorm';

export class Goals1798266600703 implements MigrationInterface {
  name = 'Goals1798266600703';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."goal_kind_enum" AS ENUM('GAIN', 'LOSE', 'MAINTAIN')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."goal_macrostyle_enum" AS ENUM('HIGH_CARB', 'HIGH_PROTEIN', 'HIGH_FAT', 'CUSTOM')`,
    );
    await queryRunner.query(
      `CREATE TABLE "goal" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "userId" uuid NOT NULL, "startsOn" date NOT NULL, "kind" "public"."goal_kind_enum" NOT NULL, "targetWeightKg" numeric(4,1), "speedKgPerWeek" numeric(3,2), "macroStyle" "public"."goal_macrostyle_enum" NOT NULL, "proteinGPerKg" numeric(3,1), "fatPercent" integer, CONSTRAINT "UQ_e26cd70244024b485f7af91bd24" UNIQUE ("userId", "startsOn"), CONSTRAINT "PK_88c8e2b461b711336c836b1e130" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "daily_target" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "userId" uuid NOT NULL, "startsOn" date NOT NULL, "kcal" integer NOT NULL, "proteinG" integer NOT NULL, "fatG" integer NOT NULL, "carbsG" integer NOT NULL, CONSTRAINT "UQ_05ce500200ecb6bfff635ad6349" UNIQUE ("userId", "startsOn"), CONSTRAINT "PK_d2763845b7d97b1313744977ec0" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "goal" ADD CONSTRAINT "FK_40bd308ea814964cec7146c6dce" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "daily_target" ADD CONSTRAINT "FK_31460aa9863939a0f6c57fdfe4a" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "daily_target" DROP CONSTRAINT "FK_31460aa9863939a0f6c57fdfe4a"`,
    );
    await queryRunner.query(
      `ALTER TABLE "goal" DROP CONSTRAINT "FK_40bd308ea814964cec7146c6dce"`,
    );
    await queryRunner.query(`DROP TABLE "daily_target"`);
    await queryRunner.query(`DROP TABLE "goal"`);
    await queryRunner.query(`DROP TYPE "public"."goal_macrostyle_enum"`);
    await queryRunner.query(`DROP TYPE "public"."goal_kind_enum"`);
  }
}
