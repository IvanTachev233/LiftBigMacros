import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { User } from '../auth/user.entity';

// What the user says about a day as a whole. A day without a row is not marked.
@Entity('log_day')
@Unique(['userId', 'date'])
export class LogDay {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'userId' })
  user!: User;

  @Column({ type: 'date' })
  date!: string;

  // Left out of every calculation (docs/spec.md, "Logged and partly logged")
  @Column({ type: 'boolean' })
  partlyLogged!: boolean;
}
