import { MigrationInterface, QueryRunner } from 'typeorm';

export class BodyData1798100266152 implements MigrationInterface {
  name = 'BodyData1798100266152';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."body_data_sex_enum" AS ENUM('MALE', 'FEMALE')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."body_data_activitylevel_enum" AS ENUM('MOSTLY_SITTING', 'LIGHTLY_ACTIVE', 'MODERATELY_ACTIVE', 'VERY_ACTIVE', 'EXTREMELY_ACTIVE')`,
    );
    await queryRunner.query(
      `CREATE TABLE "body_data" ("userId" uuid NOT NULL, "sex" "public"."body_data_sex_enum" NOT NULL, "yearOfBirth" integer NOT NULL, "heightCm" numeric(4,1) NOT NULL, "activityLevel" "public"."body_data_activitylevel_enum" NOT NULL, CONSTRAINT "PK_53cc24d774ed762f955de4b76c5" PRIMARY KEY ("userId"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "body_data" ADD CONSTRAINT "FK_53cc24d774ed762f955de4b76c5" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "body_data" DROP CONSTRAINT "FK_53cc24d774ed762f955de4b76c5"`,
    );
    await queryRunner.query(`DROP TABLE "body_data"`);
    await queryRunner.query(
      `DROP TYPE "public"."body_data_activitylevel_enum"`,
    );
    await queryRunner.query(`DROP TYPE "public"."body_data_sex_enum"`);
  }
}
