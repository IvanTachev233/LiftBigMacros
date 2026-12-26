import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { MAX_NAME_LENGTH } from '../foods/food.dto';
import {
  FoodsService,
  per100gOf,
  type FoodView,
  type WithNutrients,
} from '../foods/foods.service';
import type { Values } from '../foods/nutrition';
import { Product } from './product.entity';

/** A product of the food database as the API answers it */
export interface ProductView {
  barcode: string;
  name: string;
  brand: string | null;
  per100g: Values & WithNutrients;
}

export const toProductView = (product: Product): ProductView => ({
  barcode: product.barcode,
  name: product.name,
  brand: product.brand,
  per100g: {
    ...per100gOf(product),
    nutrients: product.nutrientsPer100g ?? undefined,
  },
});

@Injectable()
export class ProductsService {
  constructor(
    @InjectRepository(Product)
    private readonly products: Repository<Product>,
    private readonly foods: FoodsService,
  ) {}

  /**
   * Makes an own food with the product's values, typed for 100 g and without
   * servings. Copied again it makes another one (both: draft — Ivan to confirm)
   */
  async copy(userId: string, barcode: string): Promise<FoodView> {
    // Digits alone: Postgres fails on some of what a path can hold
    const product = /^\d+$/.test(barcode)
      ? await this.products.findOneBy({ barcode })
      : null;
    if (!product) throw new NotFoundException('There is no such product');
    return this.foods.create(userId, {
      name: nameWithBrand(product),
      nutrition: {
        grams: 100,
        ...per100gOf(product),
        nutrients: product.nutrientsPer100g,
      },
    });
  }
}

// An own food has no field for the brand. It is left out where the name has it
// already, or has no room for it (draft — Ivan to confirm)
function nameWithBrand({ name, brand }: Product): string {
  if (!brand || name.toLowerCase().includes(brand.toLowerCase())) return name;
  const both = `${brand} ${name}`;
  return both.length <= MAX_NAME_LENGTH ? both : name;
}
