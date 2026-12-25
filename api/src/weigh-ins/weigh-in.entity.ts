import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { User } from '../auth/user.entity';
import { NumericColumn } from '../common/numeric-column';

// Scale weight on one day of the user's own calendar, at most one a day
@Entity('weigh_in')
@Unique(['userId', 'date'])
export class WeighIn {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'userId' })
  user!: User;

  // YYYY-MM-DD as the user's device sent it, never worked out from a timestamp
  @Column({ type: 'date' })
  date!: string;

  @NumericColumn(4, 1)
  weightKg!: number;

  // False for one the user typed, which an import never changes
  @Column({ type: 'boolean', default: false })
  imported!: boolean;
}
