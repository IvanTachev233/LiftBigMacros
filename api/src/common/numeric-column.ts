import { Column } from 'typeorm';
import { numericTransformer } from './numeric-transformer';

/** An exact decimal in Postgres, a number in the entity */
export function NumericColumn(
  precision: number,
  scale: number,
  options: { nullable?: boolean } = {},
): PropertyDecorator {
  return Column({
    type: 'numeric',
    precision,
    scale,
    transformer: numericTransformer,
    ...options,
  });
}
