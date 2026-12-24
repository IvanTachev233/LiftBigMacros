import { Column, Entity, JoinColumn, OneToOne, PrimaryColumn } from 'typeorm';
import { User } from '../auth/user.entity';
import { NumericColumn } from '../common/numeric-column';
import { ActivityLevel, Sex } from '../expenditure/starting-expenditure';

// What the starting expenditure is worked out from, one row a user (ADR 0006).
// Not columns of the user, which is loaded on every request to check the token
@Entity('body_data')
export class BodyData {
  @PrimaryColumn({ type: 'uuid' })
  userId!: string;

  @OneToOne(() => User, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'userId' })
  user!: User;

  @Column({ type: 'enum', enum: Sex })
  sex!: Sex;

  // Enough for the formula, so no date of birth is kept
  @Column({ type: 'int' })
  yearOfBirth!: number;

  @NumericColumn(4, 1)
  heightCm!: number;

  @Column({ type: 'enum', enum: ActivityLevel })
  activityLevel!: ActivityLevel;
}
