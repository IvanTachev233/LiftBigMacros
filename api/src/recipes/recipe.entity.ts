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
import { RecipeIngredient } from './recipe-ingredient.entity';

// Foods with their weights, logged together. Log entries copy what they need
// from it, so it can be changed and deleted without touching a past day.
@Entity('recipe')
export class Recipe {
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

  // How many servings the whole recipe makes
  @NumericColumn(4, 1)
  servings!: number;

  // What the whole recipe weighs once cooked; without it, it can't be logged
  // by grams
  @NumericColumn(6, 1, { nullable: true })
  cookedGrams!: number | null;

  @OneToMany(() => RecipeIngredient, (ingredient) => ingredient.recipe)
  ingredients!: RecipeIngredient[];
}
