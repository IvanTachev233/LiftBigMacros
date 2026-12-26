import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { NumericColumn } from '../common/numeric-column';
import type { Nutrients } from '../foods/nutrients';
import { OwnFood } from '../foods/own-food.entity';
import { Recipe } from './recipe.entity';

// A food of a recipe with its weight. It holds a copy of the food's name and
// values: correcting the food corrects the copy too, and deleting the food
// leaves the recipe as it was (draft — Ivan to confirm).
@Entity('recipe_ingredient')
export class RecipeIngredient {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ type: 'uuid' })
  recipeId!: string;

  @ManyToOne(() => Recipe, (recipe) => recipe.ingredients, {
    onDelete: 'CASCADE',
    nullable: false,
  })
  @JoinColumn({ name: 'recipeId' })
  recipe!: Recipe;

  // Its place in the list, as the user ordered it
  @Column({ type: 'int' })
  position!: number;

  // Empty once the food is deleted. Indexed so that changing or deleting a
  // food finds its lines
  @Index()
  @Column({ type: 'uuid', nullable: true })
  foodId!: string | null;

  @ManyToOne(() => OwnFood, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'foodId' })
  food!: OwnFood | null;

  @Column({ type: 'varchar' })
  name!: string;

  @NumericColumn(6, 1)
  grams!: number;

  @NumericColumn(10, 6)
  kcalPer100g!: number;

  @NumericColumn(10, 6)
  proteinPer100g!: number;

  @NumericColumn(10, 6)
  fatPer100g!: number;

  @NumericColumn(10, 6)
  carbsPer100g!: number;

  // Empty when the food has none
  @Column({ type: 'jsonb', nullable: true })
  nutrientsPer100g!: Nutrients | null;
}
