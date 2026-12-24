import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { NumericColumn } from '../common/numeric-column';
import { OwnFood } from './own-food.entity';

// A named weight of a food, such as a slice of 30 g
@Entity('own_food_serving')
export class OwnFoodServing {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ type: 'uuid' })
  foodId!: string;

  @ManyToOne(() => OwnFood, (food) => food.servings, {
    onDelete: 'CASCADE',
    nullable: false,
  })
  @JoinColumn({ name: 'foodId' })
  food!: OwnFood;

  // Its place in the list, as the user ordered it
  @Column({ type: 'int' })
  position!: number;

  @Column({ type: 'varchar' })
  name!: string;

  @NumericColumn(5, 1)
  grams!: number;
}
