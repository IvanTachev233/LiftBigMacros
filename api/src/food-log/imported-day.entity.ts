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

// What the user ate on one day by the export of another app: one total, not
// entries, which would need a time. Only an import writes it. It doesn't count
// while the day has entries of its own.
@Entity('imported_day')
@Unique(['userId', 'date'])
export class ImportedDay {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'userId' })
  user!: User;

  @Column({ type: 'date' })
  date!: string;

  @NumericColumn(7, 1)
  kcal!: number;

  // Empty when the export has none
  @NumericColumn(7, 1, { nullable: true })
  proteinG!: number | null;

  @NumericColumn(7, 1, { nullable: true })
  fatG!: number | null;

  @NumericColumn(7, 1, { nullable: true })
  carbsG!: number | null;

  // By the export, or by what the user said about its days without a mark. The
  // user's own mark is in log_day, and either one leaves the day out
  // (draft — Ivan to confirm)
  @Column({ type: 'boolean' })
  partlyLogged!: boolean;
}
