import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { Product } from '../src/products/product.entity';
import {
  Api,
  apiFor,
  createFood,
  FoodBody,
  ID,
  messageOf,
  OATS,
  refused,
} from './api-call';
import { createE2eApp, registerAndLogin } from './e2e-app';

interface SearchBody {
  recent: FoodBody[];
  own: FoodBody[];
  products: {
    barcode: string;
    name: string;
    brand: string | null;
    per100g: FoodBody['per100g'];
  }[];
}

// Made-up products
const product = (barcode: string, brand: string | null, name: string) => ({
  barcode,
  brand,
  name,
  kcalPer100g: 412.5,
  proteinPer100g: 8.1,
  fatPer100g: 14.5,
  carbsPer100g: 60.2,
  nutrientsPer100g: { saltG: 0.457, fibreG: 0 },
});
const LONG_NAME = `Granola ${'with everything '.repeat(6).trim()}`;
const PRODUCTS = [
  product('0001', 'Hilltop', 'Chocolate Oat Bars'),
  product('0002', 'Hilltop', 'Semi Skimmed Milk'),
  product('0003', 'Valley', 'Milk Chocolate Digestives'),
  product('0004', 'Valley', 'Crème Fraîche'),
  product('0005', null, 'Milkshake Powder'),
  product('0006', 'Hilltop', 'Hilltop Lentil Soup'),
  product('0007', 'Valley', LONG_NAME),
];

// The search over recent foods, own foods and products, and copying a product
describe('Food search (e2e)', () => {
  let app: INestApplication<App>;
  let api: Api;

  const path = (q: string) => `/food-search?q=${encodeURIComponent(q)}`;
  const search = async (q: string, as = api) =>
    (await as.get(path(q)).expect(200)).body as SearchBody;
  const namesOf = (foods: { name: string }[]) => foods.map(({ name }) => name);
  const ownFor = async (q: string) => namesOf((await search(q)).own);
  const productsFor = async (q: string) => namesOf((await search(q)).products);
  const food = (name: string) => createFood(api, { ...OATS, name });
  const log = ({ id }: FoodBody) =>
    api
      .post('/log-entries/food', {
        date: '2026-12-01',
        time: '08:00',
        foodId: id,
        grams: 50,
      })
      .expect(201);
  const copy = (barcode: string) => api.post(`/products/${barcode}/copy`);
  const products = () => app.get(DataSource).getRepository(Product);

  beforeAll(async () => {
    app = await createE2eApp();
    await products().insert(PRODUCTS);
  });

  beforeEach(async () => {
    api = apiFor(app, await registerAndLogin(app));
  });

  afterAll(async () => {
    await app.close();
  });

  it('finds recent foods, then own foods, then products, each once', async () => {
    await food('Chocolate milk');
    const first = await food('Dark chocolate');
    const last = await food('White chocolate');
    await log(first);
    await log(last);
    await log(await food('Rye crackers'));

    const found = await search('chocolate');

    expect(Object.keys(found)).toEqual(['recent', 'own', 'products']);
    expect(namesOf(found.recent)).toEqual([
      'White chocolate',
      'Dark chocolate',
    ]);
    expect(namesOf(found.own)).toEqual(['Chocolate milk']);
    expect(namesOf(found.products)).toEqual([
      'Chocolate Oat Bars',
      'Milk Chocolate Digestives',
    ]);
  });

  it('answers a food as everywhere, and a product with its values', async () => {
    const own = await food('Semi skimmed milk');

    expect(await search('semi')).toEqual({
      recent: [],
      own: [own],
      products: [
        {
          barcode: '0002',
          name: 'Semi Skimmed Milk',
          brand: 'Hilltop',
          per100g: {
            kcal: 412.5,
            proteinG: 8.1,
            fatG: 14.5,
            carbsG: 60.2,
            nutrients: { saltG: 0.457, fibreG: 0 },
          },
        },
      ],
    });
  });

  it.each([
    ['choclate digestive', 'Milk Chocolate Digestives'],
    ['digestivs', 'Milk Chocolate Digestives'],
    ['skimed milk', 'Semi Skimmed Milk'],
    ['lentl soup', 'Hilltop Lentil Soup'],
  ])('finds a product by the misspelt %j', async (q, name) => {
    expect(await productsFor(q)).toEqual([name]);
  });

  it('finds a misspelt own food, too', async () => {
    await food('Porridge with raisins');

    expect(await ownFor('poridge')).toEqual(['Porridge with raisins']);
  });

  it('needs every word, in any order, and the brand is one', async () => {
    expect(await productsFor('milk hilltop')).toEqual(['Semi Skimmed Milk']);
    expect(await productsFor('hilltop biscuits')).toEqual([]);
  });

  it('puts a whole word before a part of one, and a short name first', async () => {
    expect(await productsFor('milk')).toEqual([
      'Semi Skimmed Milk',
      'Milk Chocolate Digestives',
      'Milkshake Powder',
    ]);
  });

  it('counts the brand as a part of the name, also for how short it is', async () => {
    const odd = product('0098', 'Valley Milk Chocolate and Others', 'Bar');
    await products().insert(odd);

    const found = await productsFor('milk chocolate');
    await products().delete(odd.barcode);

    expect(found).toEqual(['Milk Chocolate Digestives', 'Bar']);
  });

  it('finds a word that is not typed to its end', async () => {
    expect(await productsFor('dig')).toEqual(['Milk Chocolate Digestives']);
  });

  it('wants more of a word of three letters', async () => {
    await food('Cheddar cheese');

    // "ch" alone would be half of it
    expect(await ownFor('cho')).toEqual([]);
    expect(await productsFor('cho')).toEqual([
      'Chocolate Oat Bars',
      'Milk Chocolate Digestives',
    ]);
    expect(await productsFor('cho bars')).toEqual(['Chocolate Oat Bars']);
    // Nor does a sign or an accent make it a longer word
    expect(await ownFor('cho.')).toEqual([]);
    expect(await ownFor('cho\u0301')).toEqual([]);
  });

  it('looks for products from three characters on', async () => {
    await food('Milk');

    expect(await search('mi')).toMatchObject({
      own: [{ name: 'Milk' }],
      products: [],
    });
    expect(await productsFor('m i')).toEqual([]);
    expect(await productsFor('mi.')).toEqual([]);
    expect(await productsFor('mil')).toHaveLength(3);
  });

  it('takes no notice of accents, capitals and signs', async () => {
    await food('Rosé jam');

    expect(await productsFor('CREME fraiche')).toEqual(['Crème Fraîche']);
    expect(await productsFor('crème & fraîche!')).toEqual(['Crème Fraîche']);
    expect(await ownFor('rose')).toEqual(['Rosé jam']);
  });

  it('finds nothing with signs alone, or with SQL', async () => {
    const nothing = { recent: [], own: [], products: [] };

    expect(await search('%%')).toEqual(nothing);
    expect(await search(`'; DROP TABLE "product"; --`)).toEqual(nothing);
    expect(await products().count()).toBe(PRODUCTS.length);
  });

  it('takes a zero byte, which the database can not, for a space', async () => {
    expect(await productsFor('skimmed\0milk')).toEqual(['Semi Skimmed Milk']);
  });

  it('answers at most 20 own foods and 20 products', async () => {
    const names = Array.from({ length: 21 }, (_, i) => `Biscuit ${i}`);
    for (const name of names) await food(name);
    const many = names.map((name, i) => product(`9${i}`, null, name));
    await products().insert(many);

    const found = await search('biscuit');
    await products().delete(many.map(({ barcode }) => barcode));

    expect([found.own.length, found.products.length]).toEqual([20, 20]);
  });

  it("never finds another user's foods", async () => {
    await food('Chocolate milk');
    await log(await food('Milk chocolate'));
    const other = apiFor(app, await registerAndLogin(app));

    expect(await search('chocolate milk', other)).toMatchObject({
      recent: [],
      own: [],
    });
  });

  it.each(['', 'a', '  a ', 'a'.repeat(101)])(
    'refuses to search for %j',
    async (q) => {
      expect(await refused(api.get(path(q)))).toEqual([
        'q must be 2 to 100 characters long',
      ]);
    },
  );

  it('refuses a search without a text, or with two', async () => {
    for (const query of ['', '?q=milk&q=oats']) {
      expect(await refused(api.get(`/food-search${query}`))).toEqual([
        'q must be 2 to 100 characters long',
      ]);
    }
  });

  describe('a copied product', () => {
    it('is an own food that can be changed, and the product stays', async () => {
      const copied = (await copy('0001').expect(201)).body as FoodBody;
      const values = {
        kcal: 412.5,
        proteinG: 8.1,
        fatG: 14.5,
        carbsG: 60.2,
        nutrients: { saltG: 0.457, fibreG: 0 },
      };
      expect(copied).toEqual({
        id: ID,
        name: 'Hilltop Chocolate Oat Bars',
        nutrition: { grams: 100, ...values },
        per100g: values,
        servings: [],
      });

      const nutrition = { ...copied.nutrition, kcal: 420 };
      await api
        .put(`/foods/${copied.id}`, { name: 'My oat bars', nutrition })
        .expect(200);

      const found = await search('oat bars');
      expect(found.own).toMatchObject([
        { id: copied.id, name: 'My oat bars', per100g: { kcal: 420 } },
      ]);
      expect(found.products).toMatchObject([
        { name: 'Chocolate Oat Bars', per100g: values },
      ]);
    });

    it('has its brand in its name once, and not when there is no room', async () => {
      const nameOf = async (barcode: string) =>
        ((await copy(barcode).expect(201)).body as FoodBody).name;

      expect(await nameOf('0006')).toBe('Hilltop Lentil Soup');
      expect(await nameOf('0005')).toBe('Milkshake Powder');
      expect(await nameOf('0007')).toBe(LONG_NAME);
    });

    it('stays when the product is gone', async () => {
      await products().insert(product('0099', null, 'Short-lived crisps'));
      const { id } = (await copy('0099').expect(201)).body as FoodBody;

      await products().delete('0099');

      await api.get(`/foods/${id}`).expect(200);
    });

    it('needs a product that is there', async () => {
      for (const barcode of ['0100', 'abc', '%00']) {
        const res = await copy(barcode).expect(404);
        expect(messageOf(res)).toBe('There is no such product');
      }
    });
  });

  it('needs a signed-in user', async () => {
    const server = app.getHttpServer();

    await request(server).get('/api/food-search?q=milk').expect(401);
    await request(server).post('/api/products/0001/copy').expect(401);
  });
});
