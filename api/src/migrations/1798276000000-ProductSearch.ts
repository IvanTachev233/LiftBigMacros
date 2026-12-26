import { MigrationInterface, QueryRunner } from 'typeorm';

export class ProductSearch1798276000000 implements MigrationInterface {
  name = 'ProductSearch1798276000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "pg_trgm"`);
    // The same expression as in food-search.service.ts, or the search doesn't
    // use it. TypeORM has no such indexes, so the entity only names it
    await queryRunner.query(
      `CREATE INDEX "IDX_product_search" ON "product" USING gin (regexp_replace(normalize(coalesce("brand" || ' ', '') || "name", NFD), '[\\u0300-\\u036f]', '', 'g') gin_trgm_ops)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_product_search"`);
    await queryRunner.query(`DROP EXTENSION "pg_trgm"`);
  }
}
