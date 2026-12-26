import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { User } from '../auth/user.entity';

// What to eat in a day, from its day until the next one starts. Stored, not
// worked out again, so that a past day shows the target it had. Apart from the
// goal, as an accepted check-in changes the targets alone
@Entity('daily_target')
@Unique(['userId', 'startsOn'])
export class DailyTarget {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'userId' })
  user!: User;

  // A day of the user's own calendar
  @Column({ type: 'date' })
  startsOn!: string;

  // Whole numbers, as the targets are rounded to 25 kcal and 5 g
  @Column({ type: 'int' })
  kcal!: number;

  @Column({ type: 'int' })
  proteinG!: number;

  @Column({ type: 'int' })
  fatG!: number;

  @Column({ type: 'int' })
  carbsG!: number;
}
