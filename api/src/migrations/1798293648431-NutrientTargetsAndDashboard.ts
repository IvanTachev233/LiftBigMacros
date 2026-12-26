import { MigrationInterface, QueryRunner } from 'typeorm';

export class NutrientTargetsAndDashboard1798293648431 implements MigrationInterface {
  name = 'NutrientTargetsAndDashboard1798293648431';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."nutrient_target_kind_enum" AS ENUM('MIN', 'MAX', 'NONE')`,
    );
    await queryRunner.query(
      `CREATE TABLE "nutrient_target" ("userId" uuid NOT NULL, "nutrient" character varying NOT NULL, "kind" "public"."nutrient_target_kind_enum" NOT NULL, "amount" numeric(9,3), CONSTRAINT "CHK_b7ca79e30e4204af16b56a4430" CHECK (("kind" = 'NONE') = ("amount" IS NULL)), CONSTRAINT "PK_f4e593b63c3af8d899f2d96805c" PRIMARY KEY ("userId", "nutrient"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "dashboard" ("userId" uuid NOT NULL, "groups" jsonb NOT NULL, CONSTRAINT "PK_82db5beffb6dfcedcb2c4235f45" PRIMARY KEY ("userId"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "nutrient_target" ADD CONSTRAINT "FK_6e3287c72027a601a84fe310f44" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "dashboard" ADD CONSTRAINT "FK_82db5beffb6dfcedcb2c4235f45" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "dashboard" DROP CONSTRAINT "FK_82db5beffb6dfcedcb2c4235f45"`,
    );
    await queryRunner.query(
      `ALTER TABLE "nutrient_target" DROP CONSTRAINT "FK_6e3287c72027a601a84fe310f44"`,
    );
    await queryRunner.query(`DROP TABLE "dashboard"`);
    await queryRunner.query(`DROP TABLE "nutrient_target"`);
    await queryRunner.query(`DROP TYPE "public"."nutrient_target_kind_enum"`);
  }
}
