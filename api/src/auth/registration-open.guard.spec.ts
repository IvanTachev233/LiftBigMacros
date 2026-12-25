import { ForbiddenException } from '@nestjs/common';
import { RegistrationOpenGuard } from './registration-open.guard';

describe('RegistrationOpenGuard', () => {
  it('lets a request through while registration is open', () => {
    expect(new RegistrationOpenGuard(true).canActivate()).toBe(true);
  });

  it('refuses with 403 REGISTRATION_CLOSED while it is closed', () => {
    let refusal: unknown;
    try {
      new RegistrationOpenGuard(false).canActivate();
    } catch (error) {
      refusal = error;
    }
    expect(refusal).toBeInstanceOf(ForbiddenException);
    expect((refusal as ForbiddenException).getResponse()).toEqual({
      statusCode: 403,
      code: 'REGISTRATION_CLOSED',
      message: 'Registration is closed.',
    });
  });
});
