import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, In } from 'typeorm';
import { FoodsService, type FoodView } from '../foods/foods.service';
import { Product } from './product.entity';
import { toProductView, type ProductView } from './products.service';
import { matchSql, thresholdFor, wordsOf } from './word-match';

/** What a search finds, from the first list to look at to the last */
export interface FoodSearchView {
  /** Of the recent foods, the last logged first */
  recent: FoodView[];
  /** The user's other foods, the best match first, as the products are */
  own: FoodView[];
  products: ProductView[];
}

// Of own foods, and of products (draft — Ivan to confirm)
const MOST = 20;
// Fewer characters are a part of too many products to rank them in time
// (draft — Ivan to confirm)
const FEWEST_FOR_PRODUCTS = 3;

// As the index IDX_product_search has it, or the index isn't used
export const PRODUCT_NAME = `coalesce("brand" || ' ', '') || "name"`;

@Injectable()
export class FoodSearchService {
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly foods: FoodsService,
  ) {}

  async search(userId: string, text: string): Promise<FoodSearchView> {
    const words = wordsOf(text);
    if (words.length === 0) return { recent: [], own: [], products: [] };

    const [recent, { ownIds, products }] = await Promise.all([
      this.foods.lastLogged(userId, 'recent'),
      this.dataSource.transaction(async (manager) => {
        // What <% goes by, until the end of this transaction
        await manager.query(
          `SELECT set_config('pg_trgm.word_similarity_threshold', $1, true)`,
          [String(thresholdFor(words))],
        );
        return {
          ownIds: await matchingFoods(manager, userId, words),
          products:
            words.join('').length < FEWEST_FOR_PRODUCTS
              ? []
              : await matchingProducts(manager, words),
        };
      }),
    ]);

    const matching = new Set(ownIds);
    const recentIds = new Set(recent.map(({ id }) => id));
    const others = ownIds.filter((id) => !recentIds.has(id)).slice(0, MOST);
    return {
      recent: recent.filter(({ id }) => matching.has(id)),
      own: await this.foods.inOrder(userId, others),
      products: products.map(toProductView),
    };
  }
}

async function matchingFoods(
  manager: EntityManager,
  userId: string,
  words: string[],
): Promise<string[]> {
  const { where, orderBy } = matchSql('"name"', words, 2);
  const rows = await manager.query<{ id: string }[]>(
    `SELECT "id" FROM "own_food" WHERE "userId" = $1 AND ${where}
     ORDER BY ${orderBy}, "name", "id"`,
    [userId, ...words],
  );
  return rows.map(({ id }) => id);
}

async function matchingProducts(
  manager: EntityManager,
  words: string[],
): Promise<Product[]> {
  const { where, orderBy } = matchSql(PRODUCT_NAME, words, 1);
  const rows = await manager.query<{ barcode: string }[]>(
    `SELECT "barcode" FROM "product" WHERE ${where}
     ORDER BY ${orderBy}, "name", "barcode" LIMIT ${MOST}`,
    words,
  );
  const barcodes = rows.map(({ barcode }) => barcode);
  // Through the entity, which turns the decimals into numbers
  const products = await manager.findBy(Product, { barcode: In(barcodes) });
  const byBarcode = new Map(products.map((found) => [found.barcode, found]));
  return barcodes.flatMap((barcode) => byBarcode.get(barcode) ?? []);
}
