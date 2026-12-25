import { MigrationInterface, QueryRunner } from 'typeorm';

export class ImportedHistory1798223083373 implements MigrationInterface {
  name = 'ImportedHistory1798223083373';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "imported_day" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "userId" uuid NOT NULL, "date" date NOT NULL, "kcal" numeric(7,1) NOT NULL, "proteinG" numeric(7,1), "fatG" numeric(7,1), "carbsG" numeric(7,1), "partlyLogged" boolean NOT NULL, CONSTRAINT "UQ_30d9181ea593cbee23fde2e68da" UNIQUE ("userId", "date"), CONSTRAINT "PK_08576cbdca9f0127594381672b6" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "weigh_in" ADD "imported" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(
      `ALTER TABLE "imported_day" ADD CONSTRAINT "FK_68816d19b9e5b57f89e620531e2" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "imported_day" DROP CONSTRAINT "FK_68816d19b9e5b57f89e620531e2"`,
    );
    await queryRunner.query(`ALTER TABLE "weigh_in" DROP COLUMN "imported"`);
    await queryRunner.query(`DROP TABLE "imported_day"`);
  }
}
