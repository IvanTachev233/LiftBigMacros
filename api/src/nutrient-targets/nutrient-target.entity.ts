import {
  Check,
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import { User } from '../auth/user.entity';
import { NumericColumn } from '../common/numeric-column';
import type { NutrientName } from '../foods/nutrients';
import { NutrientTargetKind } from './default-targets';

// A user's own target for a nutrient, one that has none included. A nutrient
// without a row has its default. Those of the calories and the macros come from
// the goal and are in daily_target
@Entity('nutrient_target')
@Check(`("kind" = 'NONE') = ("amount" IS NULL)`)
export class NutrientTarget {
  @PrimaryColumn({ type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'userId' })
  user!: User;

  // A name of nutrients.ts, as in the foods' own columns
  @PrimaryColumn({ type: 'varchar' })
  nutrient!: NutrientName;

  @Column({ type: 'enum', enum: NutrientTargetKind })
  kind!: NutrientTargetKind;

  @NumericColumn(9, 3, { nullable: true })
  amount!: number | null;
}
