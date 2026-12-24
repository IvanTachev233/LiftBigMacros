import { MigrationInterface, QueryRunner } from 'typeorm';

export class WeighIns1798019813205 implements MigrationInterface {
  name = 'WeighIns1798019813205';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "weigh_in" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "userId" uuid NOT NULL, "date" date NOT NULL, "weightKg" numeric(4,1) NOT NULL, CONSTRAINT "UQ_6a48a922b8f0b6b528cbb30dc8d" UNIQUE ("userId", "date"), CONSTRAINT "PK_f0615d201f8d6f038dc796cd4ec" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "weigh_in" ADD CONSTRAINT "FK_7f2d9791f0e0e7662a6f90e91c3" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "weigh_in" DROP CONSTRAINT "FK_7f2d9791f0e0e7662a6f90e91c3"`,
    );
    await queryRunner.query(`DROP TABLE "weigh_in"`);
  }
}
