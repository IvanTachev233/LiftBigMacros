import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { ToastController } from '@ionic/angular';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { PendingEmail } from '../../core/pending-email';
import { pageDriver, recordStorageWrites } from '../../shared/page.testing';
import { VerifyEmailPage } from './verify-email.page';

describe('VerifyEmailPage', () => {
  let fixture: ComponentFixture<VerifyEmailPage>;
  let http: HttpTestingController;
  let page: ReturnType<typeof pageDriver>;
  let navigate: jasmine.Spy;
  let navigateByUrl: jasmine.Spy;
  let toast: jasmine.Spy;

  const verifyUrl = '/api/auth/verify-email';
  const resendUrl = '/api/auth/resend-verification';

  function open(email: string | null = 'jane@example.com') {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
    if (email) TestBed.inject(PendingEmail).set(email);
    const router = TestBed.inject(Router);
    navigate = spyOn(router, 'navigate').and.resolveTo(true);
    navigateByUrl = spyOn(router, 'navigateByUrl').and.resolveTo(true);
    toast = spyOn(TestBed.inject(ToastController), 'create').and.resolveTo({
      present: () => Promise.resolve(),
    } as HTMLIonToastElement);
    fixture = TestBed.createComponent(VerifyEmailPage);
    page = pageDriver(fixture);
    fixture.detectChanges();
  }

  // A fake clock for the countdown (setInterval and Date); promises stay real
  beforeEach(() => jasmine.clock().install().mockDate(new Date(2026, 9, 14, 12, 0, 0)));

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

  it('shows the address, the code field and the two actions', () => {
    open();
    expect(page.text('h1')).toBe('Check your email');
    expect(page.text('.auth-tagline')).toBe(
      'We sent a 6-digit code to jane@example.com. It expires in 15 minutes.',
    );
    expect(page.inputs().map((i) => [i.name, i.autocomplete, i.inputmode])).toEqual([
      ['code', 'one-time-code', 'numeric'],
    ]);
    expect(page.text('.resend-button')).toBe('Resend code in 60 s');
    expect(page.text('.different-email')).toBe('Use a different email');
    expect(page.submitButton()?.disabled).toBeTrue();
  });

  // Logging in with an unconfirmed address mails a new code and comes back here
  it('goes to Login without an address', () => {
    open(null);
    expect(navigate).toHaveBeenCalledOnceWith(['/login'], { replaceUrl: true });
  });

  it('sends a pasted code as 6 digits; the right one stores the session and opens the Dashboard', async () => {
    open();
    page.fill({ code: '123 456' });
    const req = http.expectOne(verifyUrl);
    expect(req.request.body).toEqual({ email: 'jane@example.com', code: '123456' });
    const token = fakeToken();
    req.flush({ access_token: token, refresh_token: 'r1', user: { id: 'u1', email: 'jane@example.com' } });
    await fixture.whenStable();
    expect(localStorage.getItem('access_token')).toBe(token);
    expect(localStorage.getItem('refresh_token')).toBe('r1');
    expect(TestBed.inject(AuthService).hasSession()).toBeTrue();
    expect(TestBed.inject(PendingEmail).get()).toBeNull();
    expect(navigateByUrl).toHaveBeenCalledOnceWith('/dashboard', { replaceUrl: true });
    expect(toast).toHaveBeenCalledOnceWith(jasmine.objectContaining({ message: 'Welcome to LiftBig Macros!' }));
  });

  it("can't be used while the code is checked, Resend code included", () => {
    open();
    tick(60_000);
    expect(resend()?.disabled).toBeFalse();
    page.fill({ code: '123456' });
    expect(page.isLocked()).toBeTrue();
    expect(resend()?.disabled).toBeTrue();
    page.submit();
    expect(http.match(verifyUrl).length).toBe(1);
  });

  it('says how many tries are left after a wrong code, and can be used again', () => {
    open();
    page.fill({ code: '111111' });
    fail(verifyUrl, 400, { message: 'Wrong code', attemptsLeft: 3 });
    expect(page.text('.field-error[role="alert"]')).toBe('Wrong code. 3 tries left.');
    expect(page.isLocked()).toBeFalse();
    page.fill({ code: '111112' });
    fail(verifyUrl, 400, { message: 'Wrong code', attemptsLeft: 1 });
    expect(page.text('.field-error')).toBe('Wrong code. 1 try left.');
    expect(TestBed.inject(AuthService).hasSession()).toBeFalse();
    expect(TestBed.inject(PendingEmail).get()).toBe('jane@example.com');
    expect(navigateByUrl).not.toHaveBeenCalled();
  });

  it('asks for a new code once the code is spent (409), and explains a lost connection', () => {
    open();
    page.fill({ code: '111111' });
    fail(verifyUrl, 409);
    expect(page.text('.field-error')).toBe('This code no longer works. Tap Resend code to get a new one.');
    page.fill({ code: '111112' });
    http.expectOne(verifyUrl).error(new ProgressEvent('offline'));
    fixture.detectChanges();
    expect(page.text('.field-error')).toBe('No connection. Check your internet and try again.');
  });

  it('keeps Resend code disabled with a countdown for 60 s, then sends a new code', () => {
    open();
    expect(resend()?.disabled).toBeTrue();
    tick(1000);
    expect(page.text('.resend-button')).toBe('Resend code in 59 s');
    tick(59_000);
    expect(page.text('.resend-button')).toBe('Resend code');
    expect(resend()?.disabled).toBeFalse();

    page.click('.resend-button');
    const req = http.expectOne(resendUrl);
    expect(req.request.body).toEqual({ email: 'jane@example.com' });
    expect(resend()?.disabled).toBeTrue();
    expect(page.isLocked()).toBeTrue();
    req.flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();
    expect(page.text('.verify-notice[role="status"]')).toBe('We sent a new code to jane@example.com.');
    expect(page.text('.resend-button')).toBe('Resend code in 60 s');
    expect(resend()?.disabled).toBeTrue();
  });

  it('waits as long as the API says when codes are asked for too often (429)', () => {
    open();
    tick(60_000);
    page.click('.resend-button');
    fail(resendUrl, 429, { retryAfterSeconds: 125 });
    expect(page.text('.field-error')).toBe('Too many codes requested. Try again in 3 min.');
    expect(page.text('.resend-button')).toBe('Resend code in 3 min');
    tick(80_000);
    expect(page.text('.resend-button')).toBe('Resend code in 45 s');
  });

  it('says when the new code could not be mailed (503)', () => {
    open();
    tick(60_000);
    page.click('.resend-button');
    fail(resendUrl, 503);
    expect(page.text('.field-error')).toBe("We couldn't send the email. Try again in a moment.");
    expect(resend()?.disabled).toBeFalse();
  });

  describe('after too many wrong codes (429)', () => {
    const tooManyWrongCodes = (retryAfterSeconds?: number) => ({
      statusCode: 429,
      message: `Too many wrong codes. Try again in ${retryAfterSeconds} s.`,
      retryAfterSeconds,
    });
    const waits = [
      ['minutes', 125, 'in 3 min'],
      ['several hours', 18_600, 'in 5 h 10 min'],
      ['no time given', undefined, 'later'],
    ] as const;

    for (const [name, seconds, wait] of waits) {
      it(`says so when a code is entered, and when to try again: ${name}`, () => {
        open();
        page.fill({ code: '111111' });
        fail(verifyUrl, 429, tooManyWrongCodes(seconds));
        expect(page.text('.field-error[role="alert"]')).toBe(`Too many wrong codes. Try again ${wait}.`);
      });

      it(`says so when a new code is asked for, and when to try again: ${name}`, () => {
        open();
        tick(60_000);
        page.click('.resend-button');
        fail(resendUrl, 429, tooManyWrongCodes(seconds));
        expect(page.text('.field-error[role="alert"]')).toBe(`Too many wrong codes. Try again ${wait}.`);
        expect(page.el('.verify-notice')).toBeNull();
      });
    }

    it('keeps the code, stores nothing, and can be used again', () => {
      open();
      const written = recordStorageWrites();
      page.fill({ code: '111111' });
      fail(verifyUrl, 429, tooManyWrongCodes(18_600));
      expect(page.text('.field-error')).toContain('Too many wrong codes.');
      expect(page.field('code')?.value).toBe('111111');
      expect(page.isLocked()).toBeFalse();
      expect(page.submitButton()?.disabled).toBeFalse();
      expect(written()).toBe('[]');

      page.submit();
      expect(page.el('.field-error')).toBeNull();
      expect(http.expectOne(verifyUrl).request.body).toEqual({ email: 'jane@example.com', code: '111111' });
    });

    // This wait is about entering codes, not about how often one may be asked for
    it('leaves the countdown of Resend code as it was when a code is entered', () => {
      open();
      tick(15_000);
      page.fill({ code: '111111' });
      fail(verifyUrl, 429, tooManyWrongCodes(18_600));
      expect(page.text('.field-error')).toContain('Too many wrong codes.');
      expect(page.text('.resend-button')).toBe('Resend code in 45 s');
      tick(45_000);
      expect(page.text('.resend-button')).toBe('Resend code');
      expect(resend()?.disabled).toBeFalse();
    });

    it('starts no countdown when Resend code gets this answer, so it can be tapped again', () => {
      open();
      tick(60_000);
      page.click('.resend-button');
      fail(resendUrl, 429, tooManyWrongCodes(18_600));
      expect(page.text('.resend-button')).toBe('Resend code');
      expect(resend()?.disabled).toBeFalse();
      expect(page.isLocked()).toBeFalse();
      page.click('.resend-button');
      expect(page.el('.field-error')).toBeNull();
      http.expectOne(resendUrl).flush(null, { status: 204, statusText: 'No Content' });
      fixture.detectChanges();
      expect(page.text('.verify-notice')).toBe('We sent a new code to jane@example.com.');
    });
  });

  it('Use a different email goes back to Register', () => {
    open();
    page.click('ion-button.different-email');
    // Replaced, so Ionic drops this page and the next address gets a new one
    expect(navigate).toHaveBeenCalledOnceWith(['/register'], { replaceUrl: true });
  });

  it('forgets the address when the screen goes away, by whichever way', () => {
    open();
    expect(TestBed.inject(PendingEmail).get()).toBe('jane@example.com');
    fixture.destroy();
    expect(TestBed.inject(PendingEmail).get()).toBeNull();
    expect(sessionStorage.getItem('pending-email')).toBeNull();
  });
});
