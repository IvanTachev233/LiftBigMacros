import { Column, Entity, JoinColumn, OneToOne, PrimaryColumn } from 'typeorm';
import { User } from '../auth/user.entity';
import type { DashboardGroup } from './dashboard-layout';

// The order the user gave the cards of the Dashboard. Without a row it is the
// app's default, which can then change with the app
@Entity('dashboard')
export class Dashboard {
  @PrimaryColumn({ type: 'uuid' })
  userId!: string;

  @OneToOne(() => User, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'userId' })
  user!: User;

  @Column({ type: 'jsonb' })
  groups!: DashboardGroup[];
}
