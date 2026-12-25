import {
  CanActivate,
  ForbiddenException,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import { REGISTRATION_OPEN } from './registration-open';

/**
 * Refuses the route while registration is closed. A guard runs before the body
 * is validated, so the answer says nothing about the address.
 */
@Injectable()
export class RegistrationOpenGuard implements CanActivate {
  constructor(@Inject(REGISTRATION_OPEN) private readonly open: boolean) {}

  canActivate(): boolean {
    if (this.open) return true;
    throw new ForbiddenException({
      statusCode: HttpStatus.FORBIDDEN,
      code: 'REGISTRATION_CLOSED',
      message: 'Registration is closed.',
    });
  }
}
