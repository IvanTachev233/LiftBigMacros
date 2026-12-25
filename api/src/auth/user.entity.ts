import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity()
export class User {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  // Trimmed and in lower case (see normalizeEmail)
  @Column({ unique: true })
  email!: string;

  // bcrypt
  @Column({ select: false })
  passwordHash!: string;

  // Signed into access tokens; raising it revokes every earlier token
  @Column({ type: 'int', default: 0, select: false })
  tokenVersion!: number;

  // Wrong passwords, at login or when changing the password, since the last
  // right one, reset or lock
  @Column({ type: 'int', default: 0, select: false })
  failedPasswordAttempts!: number;

  @Column({ type: 'timestamp', nullable: true, select: false })
  passwordLockedUntil!: Date | null;

  // When the user entered a code mailed to this address; null until then
  @Column({ type: 'timestamp', nullable: true })
  emailVerifiedAt!: Date | null;

  // Starts the 24 hours to confirm the address (see unconfirmed-accounts.ts).
  // With a time zone, unlike the other times: the database fills it in for
  // accounts from before the column, and its clock can be in another zone
  @CreateDateColumn({ type: 'timestamptz', select: false })
  createdAt!: Date;
}
