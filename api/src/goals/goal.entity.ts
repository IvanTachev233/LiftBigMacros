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
import { GoalKind, MacroStyle, WarningLine } from './targets';

// What the user wants, from its day until the next one starts. Earlier goals
// stay: a past week is judged by the goal it had
@Entity('goal')
@Unique(['userId', 'startsOn'])
export class Goal {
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

  // The day the user set this goal. Editing it adds a row with a later start
  // and the same `since`, so that past days keep the figures they had
  @Column({ type: 'date' })
  since!: string;

  @Column({ type: 'enum', enum: GoalKind })
  kind!: GoalKind;

  // Null when maintaining without one, as for goals from before it was asked
  @NumericColumn(4, 1, { nullable: true })
  targetWeightKg!: number | null;

  // Null when maintaining
  @NumericColumn(3, 2, { nullable: true })
  speedKgPerWeek!: number | null;

  @Column({ type: 'enum', enum: MacroStyle })
  macroStyle!: MacroStyle;

  // The user's own figures; null for every style but custom
  @NumericColumn(3, 1, { nullable: true })
  proteinGPerKg!: number | null;

  @Column({ type: 'int', nullable: true })
  fatPercent!: number | null;

  // The lines of Q23 that the user was warned about and took all the same, with
  // the goal or at a check-in since. A check-in warns about the others only
  @Column({ type: 'enum', enum: WarningLine, array: true, default: '{}' })
  acceptedLines!: WarningLine[];
}
