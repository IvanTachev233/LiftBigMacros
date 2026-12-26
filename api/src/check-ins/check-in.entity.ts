import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { User } from '../auth/user.entity';

export enum CheckInAnswer {
  ACCEPTED = 'ACCEPTED',
  /** Also for a check-in that had no suggestion */
  DECLINED = 'DECLINED',
}

// The answer to a week's check-in, one a week. A week without a row still
// waits; what the check-in shows is worked out anew each time
@Entity('check_in')
@Unique(['userId', 'weekStartsOn'])
export class CheckIn {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'userId' })
  user!: User;

  // A Monday
  @Column({ type: 'date' })
  weekStartsOn!: string;

  @Column({ type: 'enum', enum: CheckInAnswer })
  answer!: CheckInAnswer;
}
