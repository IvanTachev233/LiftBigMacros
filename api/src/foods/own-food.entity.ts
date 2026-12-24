import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from '../auth/user.entity';
import { NumericColumn } from '../common/numeric-column';
import { OwnFoodServing } from './own-food-serving.entity';

// A food the user entered. Log entries copy what they need from it, so it can
// be changed and deleted without touching a past day.
@Entity('own_food')
export class OwnFood {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'userId' })
  user!: User;

  @Column({ type: 'varchar' })
  name!: string;

  // The weight the user typed the values for: 100, or a serving's. The values
  // are stored per 100 g; this gives them back as they were typed.
  @NumericColumn(5, 1)
  enteredGrams!: number;

  @NumericColumn(10, 6)
  kcalPer100g!: number;

  @NumericColumn(10, 6)
  proteinPer100g!: number;

  @NumericColumn(10, 6)
  fatPer100g!: number;

  @NumericColumn(10, 6)
  carbsPer100g!: number;

  @OneToMany(() => OwnFoodServing, (serving) => serving.food)
  servings!: OwnFoodServing[];
}
