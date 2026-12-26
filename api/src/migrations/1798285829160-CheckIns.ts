import { MigrationInterface, QueryRunner } from 'typeorm';

export class CheckIns1798285829160 implements MigrationInterface {
  name = 'CheckIns1798285829160';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."check_in_answer_enum" AS ENUM('ACCEPTED', 'DECLINED')`,
    );
    await queryRunner.query(
      `CREATE TABLE "check_in" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "userId" uuid NOT NULL, "weekStartsOn" date NOT NULL, "answer" "public"."check_in_answer_enum" NOT NULL, CONSTRAINT "UQ_870fc56bed1b6c3d5ac2f8b5c5f" UNIQUE ("userId", "weekStartsOn"), CONSTRAINT "PK_9c026e16735aea10812a3888d6c" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."goal_acceptedlines_enum" AS ENUM('LOSING_FAST', 'GAINING_FAST', 'FAR_BELOW_EXPENDITURE', 'LOW_CALORIES')`,
    );
    await queryRunner.query(
      `ALTER TABLE "goal" ADD "acceptedLines" "public"."goal_acceptedlines_enum" array NOT NULL DEFAULT '{}'`,
    );
    await queryRunner.query(
      `ALTER TABLE "check_in" ADD CONSTRAINT "FK_bf6f31f3f4c20b7cd20b6e674f6" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "check_in" DROP CONSTRAINT "FK_bf6f31f3f4c20b7cd20b6e674f6"`,
    );
    await queryRunner.query(`ALTER TABLE "goal" DROP COLUMN "acceptedLines"`);
    await queryRunner.query(`DROP TYPE "public"."goal_acceptedlines_enum"`);
    await queryRunner.query(`DROP TABLE "check_in"`);
    await queryRunner.query(`DROP TYPE "public"."check_in_answer_enum"`);
  }
}
