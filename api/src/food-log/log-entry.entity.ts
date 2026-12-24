import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type ValueTransformer,
} from 'typeorm';
import { User } from '../auth/user.entity';
import { NumericColumn } from '../common/numeric-column';
import { OwnFood } from '../foods/own-food.entity';

export enum LogEntryKind {
  FOOD = 'FOOD',
  QUICK_ADD = 'QUICK_ADD',
}

// Postgres answers a time with its seconds; entries have none
const hoursAndMinutes: ValueTransformer = {
  to: (time: string) => time,
  from: (time: string) => time.slice(0, 5),
};

// Which columns each kind fills. A food's link may be empty, as it can be
// deleted. A new kind is refused until it is added here, with a migration.
const COLUMNS_FIT_KIND = `
  ("kind" = 'FOOD'
    AND num_nulls("name", "grams",
      "kcalPer100g", "proteinPer100g", "fatPer100g", "carbsPer100g",
      "proteinG", "fatG", "carbsG") = 0
    AND num_nulls("servingName", "servingGrams", "servingCount") IN (0, 3))
  OR ("kind" = 'QUICK_ADD'
    AND num_nonnulls("foodId", "grams",
      "servingName", "servingGrams", "servingCount",
      "kcalPer100g", "proteinPer100g", "fatPer100g", "carbsPer100g") = 0)
`
  .replace(/\s+/g, ' ')
  .trim();

// One line of the food log. It holds copies of everything it shows, so that
// changing or deleting the food never changes a past day.
@Entity('log_entry')
@Check(COLUMNS_FIT_KIND)
// One user's entries on one day
@Index(['userId', 'date'])
// The user's last logged foods, for the recent and frequent lists
@Index(['userId', 'createdAt'], { where: '"foodId" IS NOT NULL' })
export class LogEntry {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'userId' })
  user!: User;

  // The user's own calendar date and time of day, as their device sent them
  @Column({ type: 'date' })
  date!: string;

  @Column({ type: 'time', transformer: hoursAndMinutes })
  time!: string;

  @Column({ type: 'enum', enum: LogEntryKind })
  kind!: LogEntryKind;

  // A quick add may have none
  @Column({ type: 'varchar', nullable: true })
  name!: string | null;

  // Only for the recent and frequent lists; empty once the food is deleted.
  // Indexed so that deleting a food finds its entries
  @Index()
  @Column({ type: 'uuid', nullable: true })
  foodId!: string | null;

  @ManyToOne(() => OwnFood, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'foodId' })
  food!: OwnFood | null;

  // The weight of a food; empty for a quick add
  @NumericColumn(8, 3, { nullable: true })
  grams!: number | null;

  // The serving it was logged by, as it was then; empty when it was weighed
  @Column({ type: 'varchar', nullable: true })
  servingName!: string | null;

  @NumericColumn(5, 1, { nullable: true })
  servingGrams!: number | null;

  @NumericColumn(5, 2, { nullable: true })
  servingCount!: number | null;

  // The food's values per 100 g when it was logged, from which another amount
  // is worked out; empty for a quick add
  @NumericColumn(10, 6, { nullable: true })
  kcalPer100g!: number | null;

  @NumericColumn(10, 6, { nullable: true })
  proteinPer100g!: number | null;

  @NumericColumn(10, 6, { nullable: true })
  fatPer100g!: number | null;

  @NumericColumn(10, 6, { nullable: true })
  carbsPer100g!: number | null;

  // What the entry adds to its day, whatever its kind. A quick add's macros
  // are empty when they weren't given
  @NumericColumn(7, 1)
  kcal!: number;

  @NumericColumn(7, 1, { nullable: true })
  proteinG!: number | null;

  @NumericColumn(7, 1, { nullable: true })
  fatG!: number | null;

  @NumericColumn(7, 1, { nullable: true })
  carbsG!: number | null;

  // Orders entries of the same time, and the recent foods
  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}
