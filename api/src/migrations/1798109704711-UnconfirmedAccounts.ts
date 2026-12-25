import { MigrationInterface, QueryRunner } from 'typeorm';

export class UnconfirmedAccounts1798109704711 implements MigrationInterface {
  name = 'UnconfirmedAccounts1798109704711';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "user" ADD "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "user" DROP COLUMN "createdAt"`);
  }
}
