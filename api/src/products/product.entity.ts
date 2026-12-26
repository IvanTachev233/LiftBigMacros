import { Column, Entity, Index, PrimaryColumn } from 'typeorm';
import { NumericColumn } from '../common/numeric-column';
import type { Nutrients } from '../foods/nutrients';

// A UK product from Open Food Facts. Only its import writes this table, and
// nothing of the user's or of another source goes in: the table is under that
// database's own licence (ADR 0003).
@Entity('product')
// By the trigrams of brand and name; its migration makes it
@Index('IDX_product_search', { synchronize: false })
export class Product {
  @PrimaryColumn({ type: 'varchar' })
  barcode!: string;

  @Column({ type: 'varchar' })
  name!: string;

  @Column({ type: 'varchar', nullable: true })
  brand!: string | null;

  // Rounded as an own food takes them, so that a copy has the same values
  @NumericColumn(5, 1)
  kcalPer100g!: number;

  @NumericColumn(5, 1)
  proteinPer100g!: number;

  @NumericColumn(5, 1)
  fatPer100g!: number;

  @NumericColumn(5, 1)
  carbsPer100g!: number;

  // Only those with a value, as on an own food
  @Column({ type: 'jsonb', nullable: true })
  nutrientsPer100g!: Nutrients | null;
}
