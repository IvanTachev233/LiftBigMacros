import { MigrationInterface, QueryRunner } from 'typeorm';

export class ImportedFoods1798185703307 implements MigrationInterface {
  name = 'ImportedFoods1798185703307';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "own_food" ADD "exportName" character varying`,
    );
    await queryRunner.query(
      `ALTER TABLE "own_food" ADD CONSTRAINT "UQ_13bcffe6e4c63e1cf9bddd07477" UNIQUE ("userId", "exportName")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "own_food" DROP CONSTRAINT "UQ_13bcffe6e4c63e1cf9bddd07477"`,
    );
    await queryRunner.query(`ALTER TABLE "own_food" DROP COLUMN "exportName"`);
  }
}
