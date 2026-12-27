import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../auth/user.entity';
import { retryOnDeadlock } from '../common/retry-on-deadlock';

@Injectable()
export class AccountDeletionService {
  constructor(
    @InjectRepository(User)
    private readonly users: Repository<User>,
  ) {}

  /**
   * Deletes the user when the address is theirs, and by the foreign keys (ON
   * DELETE CASCADE) every row of theirs, sessions included. Something saved
   * for the user at that moment can hold a row while it waits for the user's,
   * which the database ends as a deadlock; then this goes again.
   */
  async delete(userId: string, email: string): Promise<void> {
    const { affected } = await retryOnDeadlock(() =>
      this.users.delete({ id: userId, email }),
    );
    if (!affected) {
      throw new BadRequestException('This is not the email of this account');
    }
  }
}
