import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { clearStoredSession } from '../../core/auth.testing';
import { pageDriver, recordStorageWrites } from '../../shared/page.testing';
import { ForgotPasswordPage } from './forgot-password.page';

describe('ForgotPasswordPage', () => {
  let fixture: ComponentFixture<ForgotPasswordPage>;
  let http: HttpTestingController;
  let page: ReturnType<typeof pageDriver>;
  let navigate: jasmine.Spy;

  const forgotUrl = '/api/auth/forgot-password';
  const resetUrl = '/api/auth/reset-password';
  const noContent = { status: 204, statusText: 'No Content' };

  // A fake clock for the countdown (setInterval and Date); promises stay real
  beforeEach(async () => {
    jasmine.clock().install().mockDate(new Date(2026, 9, 14, 12, 0, 0));
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    fixture = TestBed.createComponent(ForgotPasswordPage);
    page = pageDriver(fixture);
    await page.settle();
  });

  afterEach(() => {
    jasmine.clock().uninstall();
    http.verify();
    clearStoredSession();
  });

  const tick = (ms: number) => {
    jasmine.clock().tick(ms);
    fixture.detectChanges();
  };
  const fail = (url: string, status: number, body: object = {}) => {
    http.expectOne(url).flush(body, { status, statusText: 'Error' });
    fixture.detectChanges();
  };
  const resend = () => page.el<HTMLIonButtonElement>('ion-button.resend-button');

  describe('step 1: the address', () => {
    it('asks for the address, with Send code disabled until it looks valid', () => {
      expect(page.text('h1')).toBe('Reset password');
      expect(page.inputs().map((i) => [i.label, i.type, i.autocomplete])).toEqual([['Email', 'email', 'email']]);
      expect(page.text('form ion-button[type="submit"]')).toBe('Send code');
      expect(page.submitButton()?.disabled).toBeTrue();
      page.fill({ email: 'jane@' });
      expect(page.submitButton()?.disabled).toBeTrue();
      page.submit();
      http.expectNone(forgotUrl);
      page.fill({ email: ' jane@example.com ' });
      expect(page.submitButton()?.disabled).toBeFalse();
    });

    it("sends the trimmed address, can't be used meanwhile, then asks for the code", async () => {
      page.fill({ email: ' jane@example.com ' });
      page.submit();
      const req = http.expectOne(forgotUrl);
      expect(req.request.body).toEqual({ email: 'jane@example.com' });
      expect(page.isLocked()).toBeTrue();
      page.submit();
      http.expectNone(forgotUrl);
      req.flush(null, noContent);
      await page.settle();
      expect(page.text('h1')).toBe('Set a new password');
      expect(page.field('email')).toBeNull();
    });

    it('stays here with a message when the request fails', () => {
      page.fill({ email: 'jane@example.com' });
      for (const [status, body, message] of [
        [400, { message: ['email must be an email'] }, 'Enter a valid email address.'],
        [429, { retryAfterSeconds: 40 }, 'Too many codes requested. Try again in 40 s.'],
        [500, {}, 'Something went wrong. Please try again.'],
      ] as const) {
        page.submit();
        fail(forgotUrl, status, body);
        expect(page.text('.field-error[role="alert"]')).toBe(message);
        expect(page.text('h1')).toBe('Reset password');
        expect(page.isLocked()).toBeFalse();
      }
    });
  });

  describe('step 2: the code and a new password', () => {
    beforeEach(async () => {
      page.fill({ email: 'jane@example.com' });
      page.submit();
      http.expectOne(forgotUrl).flush(null, noContent);
      await page.settle();
    });

    const reset = () => {
      page.fill({ code: '123456', newPassword: 'New secret 1' });
      page.submit();
      return http.expectOne(resetUrl);
    };

    // The API answers the same for any address, so the screen may not claim an account exists
    it('asks for both, and does not say whether the address has an account', () => {
      expect(page.text('.auth-tagline')).toBe(
        'If jane@example.com has a LiftBig Macros account, we sent it a 6-digit code. It expires in 15 minutes.',
      );
      expect(page.inputs().map((i) => [i.label, i.type, i.autocomplete])).toEqual([
        ['6-digit code', 'text', 'one-time-code'],
        ['New password', 'password', 'new-password'],
      ]);
      expect(page.text('form ion-button[type="submit"]')).toBe('Reset password');
      page.click('.password-toggle');
      expect(page.field('newPassword')?.type).toBe('text');
      expect(page.el('.password-toggle')?.getAttribute('aria-label')).toBe('Hide password');
    });

    it('states the password rule under the field, then names what is still missing', () => {
      // One element throughout, or a screen reader would not announce the change
      const status = page.el('.password-rule[role="status"]')!;
      const hint = () => status.textContent?.trim();
      expect(page.el('ion-input[name="newPassword"] + .password-rule')).toBe(status);
      expect(hint()).toBe(
        'At least 8 characters, with an uppercase letter, a lowercase letter, a digit and a symbol or a space.',
      );
      expect(page.field('newPassword')?.placeholder).toBeFalsy();
      page.fill({ code: '123456', newPassword: 'secret--' });
      expect(hint()).toBe('Your password still needs an uppercase letter and a digit.');
      expect(page.submitButton()?.disabled).toBeTrue();
      page.submit();
      http.expectNone(resetUrl);
      page.fill({ newPassword: 'Secret-1' });
      expect(hint()).toBe('Your password has all it needs.');
      expect(page.submitButton()?.disabled).toBeFalse();
      expect(page.el('.password-rule[role="status"]')).toBe(status);
      // Typing never interrupts a screen reader
      expect(page.el('[role="alert"]')).toBeNull();
    });

    it('describes the password field with the rule', () => {
      // Ionic hands the attribute on to the native input once it has set the field up
      const described = `[aria-describedby="${page.el('.password-rule')!.id}"]`;
      expect(page.el(described)?.closest('ion-input')).toBe(page.field('newPassword'));
    });

    it('enables Reset password with 6 digits and a password with all the rule asks for, up to 72 bytes; a full code alone sends nothing', () => {
      const disabled = () => page.submitButton()?.disabled;
      page.fill({ code: '12 34 56' });
      http.expectNone(resetUrl);
      expect(disabled()).toBeTrue();
      page.fill({ newPassword: 'Secre-1' });
      expect(disabled()).toBeTrue();
      page.fill({ newPassword: 'Secret-1' + 'a'.repeat(65) });
      expect(disabled()).toBeTrue();
      expect(page.text('.field-error')).toBe('That password is too long. Use a shorter one.');
      // Lacks parts as well, but isn't asked for more
      page.fill({ newPassword: 'a'.repeat(73) });
      expect(page.text('.field-error')).toBe('That password is too long. Use a shorter one.');
      expect(page.text('.password-rule')).toBe('');
      page.fill({ newPassword: 'Secret-1' });
      expect(disabled()).toBeFalse();
    });

    it("resets, can't be used meanwhile, then opens Login with the address, which stays out of the URL", async () => {
      const written = recordStorageWrites();
      const req = reset();
      expect(req.request.body).toEqual({ email: 'jane@example.com', code: '123456', newPassword: 'New secret 1' });
      expect(page.isLocked()).toBeTrue();
      expect(resend()?.disabled).toBeTrue();
      page.submit();
      http.expectNone(resetUrl);
      req.flush(null, noContent);
      await page.settle();
      expect(navigate).toHaveBeenCalledOnceWith(['/login'], {
        queryParams: { passwordReset: 1 },
        state: { email: 'jane@example.com' },
        replaceUrl: true,
      });
      expect(written()).not.toContain('New secret 1');
    });

    for (const [name, status, body, message] of [
      ['a wrong code, with the tries left', 400, { message: 'Wrong code', attemptsLeft: 3 }, 'Wrong code. 3 tries left.'],
      ['a spent code', 409, {}, 'This code no longer works. Tap Resend code to get a new one.'],
      ['a password the API refuses', 400, { message: ['newPassword is too long'] }, 'Use a password of 8 to 72 characters, with an uppercase letter, a lowercase letter, a digit and a symbol or a space.'],
      ['a server error', 500, {}, 'Something went wrong. Please try again.'],
    ] as const) {
      it(`explains ${name}, and keeps the new password`, () => {
        reset().flush(body, { status, statusText: 'Error' });
        fixture.detectChanges();
        expect(page.text('.field-error[role="alert"]')).toBe(message);
        expect(page.field('newPassword')?.value).toBe('New secret 1');
        expect(page.isLocked()).toBeFalse();
        expect(navigate).not.toHaveBeenCalled();
      });
    }

    describe('after too many wrong codes (429)', () => {
      const refuse = (retryAfterSeconds?: number) => {
        reset().flush(
          {
            statusCode: 429,
            message: `Too many wrong codes. Try again in ${retryAfterSeconds} s.`,
            retryAfterSeconds,
          },
          { status: 429, statusText: 'Too Many Requests' },
        );
        fixture.detectChanges();
      };

      for (const [name, seconds, wait] of [
        ['minutes', 125, 'in 3 min'],
        ['several hours', 18_600, 'in 5 h 10 min'],
        ['no time given', undefined, 'later'],
      ] as const) {
        it(`says so, and when to try again: ${name}`, () => {
          refuse(seconds);
          expect(page.text('.field-error[role="alert"]')).toBe(`Too many wrong codes. Try again ${wait}.`);
        });
      }

      it('keeps the code and the new password, stores nothing, and can be used again', () => {
        const written = recordStorageWrites();
        refuse(18_600);
        expect(page.text('.field-error')).toContain('Too many wrong codes.');
        expect(page.field('code')?.value).toBe('123456');
        expect(page.field('newPassword')?.value).toBe('New secret 1');
        expect(page.isLocked()).toBeFalse();
        expect(page.submitButton()?.disabled).toBeFalse();
        expect(navigate).not.toHaveBeenCalled();
        expect(written()).toBe('[]');

        page.submit();
        expect(page.el('.field-error')).toBeNull();
        expect(http.expectOne(resetUrl).request.body).toEqual({
          email: 'jane@example.com',
          code: '123456',
          newPassword: 'New secret 1',
        });
      });

      // This wait is about entering codes, not about how often one may be asked for
      it('leaves the countdown of Resend code as it was', () => {
        tick(15_000);
        refuse(18_600);
        expect(page.text('.field-error')).toContain('Too many wrong codes.');
        expect(page.text('.resend-button')).toBe('Resend code in 45 s');
        tick(45_000);
        expect(resend()?.disabled).toBeFalse();
      });
    });

    it('sends a new code once the countdown ends', () => {
      expect(page.text('.resend-button')).toBe('Resend code in 60 s');
      expect(resend()?.disabled).toBeTrue();
      tick(60_000);
      expect(page.text('.resend-button')).toBe('Resend code');
      page.click('.resend-button');
      const req = http.expectOne(forgotUrl);
      expect(req.request.body).toEqual({ email: 'jane@example.com' });
      req.flush(null, noContent);
      fixture.detectChanges();
      expect(page.text('.verify-notice[role="status"]')).toBe(
        "We've asked for another code for jane@example.com. If none comes, try again later.",
      );
      expect(page.text('.resend-button')).toBe('Resend code in 60 s');
    });

    it('waits as long as the API says after a 429', () => {
      tick(60_000);
      page.click('.resend-button');
      fail(forgotUrl, 429, { retryAfterSeconds: 125 });
      expect(page.text('.field-error')).toBe('Too many codes requested. Try again in 3 min.');
      expect(page.text('.resend-button')).toBe('Resend code in 3 min');
    });

    it('Use a different email goes back to step 1 with the address kept and the rest cleared', async () => {
      page.fill({ code: '123456', newPassword: 'New secret 1' });
      page.click('ion-button.different-email');
      await page.settle();
      expect(page.text('h1')).toBe('Reset password');
      expect(page.field('email')?.value).toBe('jane@example.com');
      page.submit();
      http.expectOne(forgotUrl).flush(null, noContent);
      await page.settle();
      expect([page.field('code')?.value, page.field('newPassword')?.value]).toEqual(['', '']);
    });
  });
});
