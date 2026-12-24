import type { ValueTransformer } from 'typeorm';

// Postgres sends a numeric column as text; the entity holds a number
export const numericTransformer: ValueTransformer = {
  to: (value: number | null) => value,
  from: (value: string | null) => (value === null ? null : Number(value)),
};
