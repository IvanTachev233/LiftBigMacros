import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { PendingEmail } from '../../core/pending-email';
import { pageDriver, recordStorageWrites } from '../../shared/page.testing';
import { LoginPage } from './login.page';

describe('LoginPage', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;
  let page: ReturnType<typeof pageDriver>;
  let navigate: jasmine.Spy;
  let navigateByUrl: jasmine.Spy;
  const loginUrl = '/api/auth/login';

  async function open(url = '/login') {
    harness = await RouterTestingHarness.create(url);
    page = pageDriver(harness.fixture);
    await page.settle();
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    navigateByUrl = spyOn(TestBed.inject(Router), 'navigateByUrl').and.resolveTo(true);
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: 'login', component: LoginPage }]),
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    clearStoredSession();
  });

  /** Sends the form and returns the request */
  const logIn = () => {
    page.fill({ email: ' jane@example.com ', password: ' my secret ' });
    page.submit();
    return http.expectOne(loginUrl);
  };

  it('names the product, asks for email and password, and links to Register and Forgot password', async () => {
    await open();
    expect(page.text('.wordmark')).toBe('LiftBig Macros.');
    expect(page.inputs().map((i) => [i.label, i.type, i.autocomplete])).toEqual([
      ['Email', 'email', 'email'],
      ['Password', 'password', 'current-password'],
    ]);
    expect(page.text('form ion-button[type="submit"]')).toBe('Log in');
    expect(page.text('a[href="/register"]')).toBe('Create an account');
    expect(page.text('a[href="/forgot-password"]')).toBe('Forgot password?');
    expect(page.el('[role="status"]')).toBeNull();
  });

  it('shows and hides the password', async () => {
    await open();
    const toggle = () => [
      page.field('password')?.type,
      page.el('.password-toggle')?.getAttribute('aria-pressed'),
      page.el('.password-toggle')?.getAttribute('aria-label'),
    ];
    expect(toggle()).toEqual(['password', 'false', 'Show password']);
    page.click('.password-toggle');
    expect(toggle()).toEqual(['text', 'true', 'Hide password']);
  });

  it('keeps Log in disabled until both fields are filled', async () => {
    await open();
    expect(page.submitButton()?.disabled).toBeTrue();
    page.fill({ email: 'jane@example.com' });
    expect(page.submitButton()?.disabled).toBeTrue();
    page.submit();
    http.expectNone(loginUrl);
    page.fill({ email: '  ', password: 'my secret' });
    expect(page.submitButton()?.disabled).toBeTrue();
    page.fill({ email: 'jane@example.com' });
    expect(page.submitButton()?.disabled).toBeFalse();
  });

  it('sends the trimmed address and the password as typed; success stores the session and opens the Dashboard', async () => {
    await open();
    const written = recordStorageWrites();
    const token = fakeToken();
    const req = logIn();
    expect(req.request.body).toEqual({ email: 'jane@example.com', password: ' my secret ' });
    req.flush({ access_token: token, refresh_token: 'r1', user: { id: 'u1', email: 'jane@example.com' } });
    await page.settle();
    expect(localStorage.getItem('access_token')).toBe(token);
    expect(localStorage.getItem('refresh_token')).toBe('r1');
    expect(TestBed.inject(AuthService).hasSession()).toBeTrue();
    expect(navigateByUrl).toHaveBeenCalledOnceWith('/dashboard', { replaceUrl: true });
    expect(written()).not.toContain('my secret');
  });

  it("can't be used while the request is running, and can again after a refusal", async () => {
    await open();
    const req = logIn();
    expect(page.isLocked()).toBeTrue();
    page.submit();
    http.expectNone(loginUrl);
    req.flush({ message: 'Invalid credentials' }, { status: 401, statusText: 'Unauthorized' });
    await page.settle();
    expect(page.isLocked()).toBeFalse();
    expect(page.submitButton()?.disabled).toBeFalse();
  });

  it('says so when the address or password is wrong, and keeps both fields as typed', async () => {
    await open();
    logIn().flush({ message: 'Invalid credentials' }, { status: 401, statusText: 'Unauthorized' });
    await page.settle();
    expect(page.text('.field-error[role="alert"]')).toBe('Wrong email or password.');
    expect(page.field('password')?.value).toBe(' my secret ');
    expect(page.field('password')?.type).toBe('password');
    expect(TestBed.inject(AuthService).hasSession()).toBeFalse();
    expect(navigate).not.toHaveBeenCalled();
    expect(navigateByUrl).not.toHaveBeenCalled();

    // The message goes with the next try
    page.submit();
    expect(page.el('.field-error')).toBeNull();
    http.expectOne(loginUrl);
  });

  it('opens Check your email for an unconfirmed address, with the address as the API has it', async () => {
    await open();
    const written = recordStorageWrites();
    page.fill({ email: 'Jane@Example.com', password: 'my secret' });
    page.submit();
    http
      .expectOne(loginUrl)
      .flush({ code: 'EMAIL_NOT_VERIFIED', email: 'jane@example.com' }, { status: 403, statusText: 'Forbidden' });
    await page.settle();
    expect(TestBed.inject(PendingEmail).get()).toBe('jane@example.com');
    expect(navigate).toHaveBeenCalledOnceWith(['/verify-email']);
    expect(page.el('.field-error')).toBeNull();
    // Ionic keeps this page behind the next one
    expect(page.field('password')?.value).toBe('');
    expect(page.isLocked()).toBeFalse();
    expect(written()).not.toContain('my secret');
  });

  for (const [name, status, body, message] of [
    ['a lost connection', 0, {}, 'No connection. Check your internet and try again.'],
    ['too many tries', 429, { retryAfterSeconds: 125 }, 'Too many tries. Try again in 3 min.'],
    ['another 403', 403, {}, 'Something went wrong. Please try again.'],
    ['a server error', 500, {}, 'Something went wrong. Please try again.'],
  ] as const) {
    it(`explains ${name}`, async () => {
      await open();
      const req = logIn();
      if (status === 0) req.error(new ProgressEvent('offline'));
      else req.flush(body, { status, statusText: 'Error' });
      await page.settle();
      expect(page.text('.field-error[role="alert"]')).toBe(message);
      expect(navigate).not.toHaveBeenCalled();
      expect(page.isLocked()).toBeFalse();
    });
  }

  describe('after too many wrong passwords (429)', () => {
    const refuse = (retryAfterSeconds?: number) =>
      http.expectOne(loginUrl).flush(
        {
          statusCode: 429,
          message: `Too many wrong passwords. Try again in ${retryAfterSeconds} s.`,
          retryAfterSeconds,
        },
        { status: 429, statusText: 'Too Many Requests' },
      );
    const typeAndSend = () => {
      page.fill({ email: ' jane@example.com ', password: ' my secret ' });
      page.submit();
    };

    for (const [name, seconds, wait] of [
      ['the whole lock', 900, 'in 15 min'],
      ['what is left of it', 130, 'in 3 min'],
      ['several hours', 18_600, 'in 5 h 10 min'],
      ['no time given', undefined, 'later'],
    ] as const) {
      it(`says when to try again, and that the password can be reset: ${name}`, async () => {
        await open();
        typeAndSend();
        refuse(seconds);
        await page.settle();
        expect(page.text('.field-error[role="alert"]')).toBe(
          `Too many wrong passwords. Try again ${wait}. You can also reset your password.`,
        );
      });
    }

    it('keeps both fields as typed, and can be used again', async () => {
      await open();
      typeAndSend();
      refuse(900);
      await page.settle();
      expect(page.text('.field-error')).toContain('Too many wrong passwords.');
      expect(page.field('email')?.value).toBe(' jane@example.com ');
      expect(page.field('password')?.value).toBe(' my secret ');
      expect(page.isLocked()).toBeFalse();
      expect(page.submitButton()?.disabled).toBeFalse();

      // The message goes with the next try, its link too
      page.submit();
      expect(page.el('.field-error')).toBeNull();
      http
        .expectOne(loginUrl)
        .flush({ access_token: fakeToken(), refresh_token: 'r1', user: { id: 'u1', email: 'jane@example.com' } });
      expect(navigateByUrl).toHaveBeenCalledOnceWith('/dashboard', { replaceUrl: true });
    });

    it('offers the reset link only for this refusal', async () => {
      await open();
      typeAndSend();
      refuse(900);
      await page.settle();
      expect(page.text('.field-error a')).toBe('reset your password');
      page.submit();
      http.expectOne(loginUrl).flush({}, { status: 401, statusText: 'Unauthorized' });
      await page.settle();
      expect(page.text('.field-error')).toBe('Wrong email or password.');
      expect(page.el('.field-error a')).toBeNull();
    });

    it('opens Forgot password with the address outside the URL, and stores nothing', async () => {
      await open();
      const written = recordStorageWrites();
      typeAndSend();
      refuse(900);
      await page.settle();
      expect(page.el('.field-error a')).toBeTruthy();
      page.el('.field-error a')?.click();
      expect(navigateByUrl).toHaveBeenCalledTimes(1);
      const [url, extras] = navigateByUrl.calls.mostRecent()?.args ?? [];
      expect(String(url)).toBe('/forgot-password');
      expect(extras?.state).toEqual({ email: 'jane@example.com' });
      expect(written()).toBe('[]');
    });

    it('drops the message once the password was reset', async () => {
      harness = await RouterTestingHarness.create('/login');
      page = pageDriver(harness.fixture);
      await page.settle();
      typeAndSend();
      refuse(900);
      await page.settle();
      expect(page.text('.field-error')).toContain('Too many wrong passwords.');
      await harness.navigateByUrl('/login?passwordReset=1');
      await page.settle();
      expect(page.text('[role="status"]')).toBe('Password reset. Log in with your new password.');
      expect(page.el('.field-error')).toBeNull();
    });
  });

  it('says that the password was reset, until Login is opened without that', async () => {
    harness = await RouterTestingHarness.create('/login?passwordReset=1');
    page = pageDriver(harness.fixture);
    await page.settle();
    expect(page.text('[role="status"]')).toBe('Password reset. Log in with your new password.');
    await harness.navigateByUrl('/login');
    await page.settle();
    expect(page.el('form')).toBeTruthy();
    expect(page.el('[role="status"]')).toBeNull();
  });
});
