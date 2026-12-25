import { MigrationInterface, QueryRunner } from 'typeorm';

export class LogCopies1798181742412 implements MigrationInterface {
  name = 'LogCopies1798181742412';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "log_entry" ADD "copyId" uuid`);
    await queryRunner.query(
      `CREATE INDEX "IDX_adfa8f810ec462ac341f6d32a0" ON "log_entry" ("copyId") WHERE "copyId" IS NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_adfa8f810ec462ac341f6d32a0"`,
    );
    await queryRunner.query(`ALTER TABLE "log_entry" DROP COLUMN "copyId"`);
  }
}
