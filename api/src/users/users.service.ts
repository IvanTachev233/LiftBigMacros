import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuthUser } from '../auth/auth-user.interface';
import { User } from '../auth/user.entity';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly users: Repository<User>,
  ) {}

  /** The profile, from the current row rather than the token */
  async me(user: AuthUser): Promise<AuthUser> {
    const { id, email } = await this.users.findOneByOrFail({ id: user.id });
    return { id, email };
  }
}
