import type { QueryRunner } from 'typeorm';
import { ProductSearch1798276000000 } from '../migrations/1798276000000-ProductSearch';
import { PRODUCT_NAME } from './food-search.service';
import { withoutAccents } from './word-match';

describe('the search over products', () => {
  // With another one the search still finds the same, but reads every product
  it('compares with the expression that the index has', async () => {
    const query = jest.fn<Promise<void>, [string]>(() => Promise.resolve());

    await new ProductSearch1798276000000().up({
      query,
    } as unknown as QueryRunner);

    expect(query.mock.calls.flat().join()).toContain(
      `USING gin (${withoutAccents(PRODUCT_NAME)} gin_trgm_ops)`,
    );
  });
});
