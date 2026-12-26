import { Length } from 'class-validator';
import { Trim } from '../common/name';

export class FoodSearchDto {
  // One letter would be like a word in most names, and no name has more than 100
  // (draft — Ivan to confirm)
  @Trim()
  @Length(2, 100, { message: 'q must be 2 to 100 characters long' })
  q!: string;
}
