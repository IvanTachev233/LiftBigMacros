import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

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

  // Wrong passwords at login since the last right one, reset or lock
  @Column({ type: 'int', default: 0, select: false })
  failedPasswordAttempts!: number;

  @Column({ type: 'timestamp', nullable: true, select: false })
  passwordLockedUntil!: Date | null;

  // When the user entered a code mailed to this address; null until then
  @Column({ type: 'timestamp', nullable: true })
  emailVerifiedAt!: Date | null;
}
