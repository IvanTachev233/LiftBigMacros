import type { Request } from 'express';
import { User } from './user.entity';

// Claims signed into the access token (see AuthService)
export interface JwtPayload {
  sub: string;
  email: string;
  // The user's token version when signed
  ver: number;
}

// What JwtStrategy.validate() attaches to req.user
export type AuthUser = Pick<User, 'id' | 'email'>;

export interface AuthenticatedRequest extends Request {
  user: AuthUser;
}
