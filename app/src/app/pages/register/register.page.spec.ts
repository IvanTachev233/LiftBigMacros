import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession } from '../../core/auth.testing';
import { PendingEmail } from '../../core/pending-email';
import { pageDriver, recordStorageWrites } from '../../shared/page.testing';
import { RegisterPage } from './register.page';

describe('RegisterPage', () => {
  let fixture: ComponentFixture<RegisterPage>;
  let http: HttpTestingController;
  let page: ReturnType<typeof pageDriver>;
  let navigate: jasmine.Spy;
  const registerUrl = '/api/auth/register';
  const valid = { email: 'jane@example.com', password: 'my secret', confirmPassword: 'my secret' };

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    fixture = TestBed.createComponent(RegisterPage);
    page = pageDriver(fixture);
    await page.settle();
  });

  afterEach(() => {
    http.verify();
    clearStoredSession();
  });

  const register = () => {
    page.fill(valid);
    page.submit();
    return http.expectOne(registerUrl);
  };

  it('asks for the email and the password twice, and nothing else', () => {
    expect(page.text('h1')).toBe('Create account');
    expect(page.inputs().map((i) => [i.label, i.type, i.autocomplete])).toEqual([
      ['Email', 'email', 'email'],
      ['Password', 'password', 'new-password'],
      ['Confirm password', 'password', 'new-password'],
    ]);
    expect(page.el('ion-segment, ion-checkbox, ion-toggle')).toBeNull();
    expect(page.text('form ion-button[type="submit"]')).toBe('Create account');
    expect(page.text('a[href="/login"]')).toBe('Log in');
  });

  it('shows and hides both passwords with one button', () => {
    const types = () => page.inputs().map((i) => i.type);
    page.click('.password-toggle');
    expect(types()).toEqual(['email', 'text', 'text']);
    expect(page.el('.password-toggle')?.getAttribute('aria-pressed')).toBe('true');
    expect(page.el('.password-toggle')?.getAttribute('aria-label')).toBe('Hide password');
    page.click('.password-toggle');
    expect(types()).toEqual(['email', 'password', 'password']);
  });

  it('keeps Create account disabled until the address is valid and the passwords match, of 6 characters or more', () => {
    const disabled = () => page.submitButton()?.disabled;
    expect(disabled()).toBeTrue();
    page.fill({ ...valid, email: 'jane@example' });
    expect(disabled()).toBeTrue();
    page.fill({ email: valid.email, password: '12345', confirmPassword: '12345' });
    expect(disabled()).toBeTrue();
    page.fill({ password: '123456', confirmPassword: '1234567' });
    expect(disabled()).toBeTrue();
    expect(page.text('.field-error')).toBe('Passwords do not match.');
    page.submit();
    http.expectNone(registerUrl);
    page.fill({ confirmPassword: '123456' });
    expect(disabled()).toBeFalse();
    expect(page.el('.field-error')).toBeNull();
  });

  // The API counts bytes: past 72 its hash would ignore the rest
  it('refuses a password over 72 bytes, however few characters that is', () => {
    const fill = (password: string) => page.fill({ ...valid, password, confirmPassword: password });
    fill('a'.repeat(72));
    expect(page.submitButton()?.disabled).toBeFalse();
    fill('a'.repeat(73));
    expect(page.submitButton()?.disabled).toBeTrue();
    expect(page.text('.field-error')).toBe('That password is too long. Use a shorter one.');
    fill('ж'.repeat(37));
    expect(page.submitButton()?.disabled).toBeTrue();
    fill('ж'.repeat(36));
    expect(page.submitButton()?.disabled).toBeFalse();
  });

  it('sends the trimmed address and the password, then opens Check your email without signing in', async () => {
    const written = recordStorageWrites();
    page.fill({ ...valid, email: ' Jane@Example.com ' });
    page.submit();
    const req = http.expectOne(registerUrl);
    expect(req.request.body).toEqual({ email: 'Jane@Example.com', password: 'my secret' });
    // The API answers with the address as it keeps it
    req.flush({ verificationRequired: true, email: 'jane@example.com' }, { status: 201, statusText: 'Created' });
    await page.settle();
    expect(TestBed.inject(PendingEmail).get()).toBe('jane@example.com');
    expect(navigate).toHaveBeenCalledOnceWith(['/verify-email']);
    expect(TestBed.inject(AuthService).hasSession()).toBeFalse();
    // Ionic keeps this page behind the next one
    expect([page.field('password')?.value, page.field('confirmPassword')?.value]).toEqual(['', '']);
    expect(page.isLocked()).toBeFalse();
    expect(written()).not.toContain('my secret');
  });

  it("can't be used while the request is running", () => {
    register();
    expect(page.isLocked()).toBeTrue();
    page.submit();
    http.expectNone(registerUrl);
  });

  for (const [name, status, body, message] of [
    ['an address that has an account', 409, { message: 'Email already exists' }, 'This email already has an account. Log in instead.'],
    ['a password the API refuses', 400, { message: ['password is too long'] }, 'Use a password of 6 to 72 characters.'],
    ['an address the API refuses', 400, { message: ['email must be an email'] }, 'Enter a valid email address.'],
    ['too many tries', 429, { retryAfterSeconds: 40 }, 'Too many tries. Try again in 40 s.'],
    ['a lost connection', 0, {}, 'No connection. Check your internet and try again.'],
    ['a mail that could not be sent', 503, {}, "We couldn't send the email. Try again in a moment."],
    ['a server error', 500, {}, 'Something went wrong. Please try again.'],
  ] as const) {
    it(`explains ${name}, and can be used again`, async () => {
      const req = register();
      if (status === 0) req.error(new ProgressEvent('offline'));
      else req.flush(body, { status, statusText: 'Error' });
      await page.settle();
      expect(page.text('.field-error[role="alert"]')).toBe(message);
      expect(page.field('password')?.value).toBe('my secret');
      expect(navigate).not.toHaveBeenCalled();
      expect(TestBed.inject(PendingEmail).get()).toBeNull();
      expect(page.isLocked()).toBeFalse();
    });
  }
});
