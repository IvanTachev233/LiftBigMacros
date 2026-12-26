import { MigrationInterface, QueryRunner } from 'typeorm';

export class ProductSearch1798276000000 implements MigrationInterface {
  name = 'ProductSearch1798276000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "pg_trgm"`);
    // The same expression as in the search, or it isn't used; a test compares
    // them. TypeORM has no such indexes, so the entity only names it
    await queryRunner.query(
      `CREATE INDEX "IDX_product_search" ON "product" USING gin (regexp_replace(normalize(coalesce("brand" || ' ', '') || "name", NFD), '[\\u0300-\\u036f]', '', 'g') gin_trgm_ops)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_product_search"`);
    // The extension stays, as it may have been there before
  }
}
