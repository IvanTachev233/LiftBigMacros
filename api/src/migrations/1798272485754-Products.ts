import { MigrationInterface, QueryRunner } from 'typeorm';

export class Products1798272485754 implements MigrationInterface {
  name = 'Products1798272485754';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "product" ("barcode" character varying NOT NULL, "name" character varying NOT NULL, "brand" character varying, "kcalPer100g" numeric(5,1) NOT NULL, "proteinPer100g" numeric(5,1) NOT NULL, "fatPer100g" numeric(5,1) NOT NULL, "carbsPer100g" numeric(5,1) NOT NULL, "nutrientsPer100g" jsonb, CONSTRAINT "PK_7ac18742b02b8af41afdaa3b9a9" PRIMARY KEY ("barcode"))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "product"`);
  }
}
