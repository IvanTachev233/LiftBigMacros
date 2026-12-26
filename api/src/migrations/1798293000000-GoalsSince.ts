import { MigrationInterface, QueryRunner } from 'typeorm';

export class GoalsSince1798293000000 implements MigrationInterface {
  name = 'GoalsSince1798293000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "goal" ADD "since" date`);
    // Until now every change started a goal of its own
    await queryRunner.query(`UPDATE "goal" SET "since" = "startsOn"`);
    await queryRunner.query(
      `ALTER TABLE "goal" ALTER COLUMN "since" SET NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "goal" DROP COLUMN "since"`);
  }
}
