import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { RouteReuseStrategy, Router, provideRouter } from '@angular/router';
import { IonicModule, IonicRouteStrategy, NavController } from '@ionic/angular';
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
  const registrationUrl = '/api/auth/registration';
  const valid = { email: 'jane@example.com', password: 'My secret 1', confirmPassword: 'My secret 1' };

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    create();
    enter().flush({ open: true });
    await page.settle();
  });

  afterEach(() => {
    http.verify();
    clearStoredSession();
  });

  const create = () => {
    fixture = TestBed.createComponent(RegisterPage);
    page = pageDriver(fixture);
    fixture.detectChanges();
  };
  /** What Ionic does each time the page comes to the front; returns the question to the API */
  const enter = () => {
    fixture.componentInstance.ionViewWillEnter();
    fixture.detectChanges();
    return http.expectOne({ method: 'GET', url: registrationUrl });
  };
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

  it('shows and hides each password with its own button', () => {
    const types = () => page.inputs().map((i) => i.type);
    page.click('.password-toggle');
    expect(types()).toEqual(['email', 'text', 'password']);
    expect(page.el('.password-toggle')?.getAttribute('aria-pressed')).toBe('true');
    expect(page.el('.password-toggle')?.getAttribute('aria-label')).toBe('Hide password');
    page.click('.password-toggle');
    page.click('[name="confirmPassword"] .password-toggle');
    expect(types()).toEqual(['email', 'password', 'text']);
    expect(page.el('[name="confirmPassword"] .password-toggle')?.getAttribute('aria-label')).toBe(
      'Hide repeated password',
    );
  });

  it('states the password rule under the field, then names what is still missing', () => {
    // One element throughout, or a screen reader would not announce the change
    const status = page.el('.password-rule[role="status"]')!;
    const hint = () => status.textContent?.trim();
    expect(page.el('ion-input[name="password"] + .password-rule')).toBe(status);
    expect(hint()).toBe(
      'At least 8 characters, with an uppercase letter, a lowercase letter, a digit and a symbol or a space.',
    );
    expect(page.field('password')?.placeholder).toBeFalsy();
    page.fill({ ...valid, password: 'secret--', confirmPassword: 'secret--' });
    expect(hint()).toBe('Your password still needs an uppercase letter and a digit.');
    expect(page.submitButton()?.disabled).toBeTrue();
    page.submit();
    http.expectNone(registerUrl);
    page.fill({ password: 'Secret-1', confirmPassword: 'Secret-1' });
    expect(hint()).toBe('Your password has all it needs.');
    expect(page.submitButton()?.disabled).toBeFalse();
    expect(page.el('.password-rule[role="status"]')).toBe(status);
    // Typing never interrupts a screen reader
    expect(page.el('[role="alert"]')).toBeNull();
  });

  it('describes the password field with the rule', () => {
    // Ionic hands the attribute on to the native input once it has set the field up
    const described = `[aria-describedby="${page.el('.password-rule')!.id}"]`;
    expect(page.el(described)?.closest('ion-input')).toBe(page.field('password'));
  });

  it('keeps Create account disabled until the address is valid and the passwords match, with all the rule asks for', () => {
    const disabled = () => page.submitButton()?.disabled;
    expect(disabled()).toBeTrue();
    page.fill({ ...valid, email: 'jane@example' });
    expect(disabled()).toBeTrue();
    page.fill({ email: valid.email, password: 'Secre-1', confirmPassword: 'Secre-1' });
    expect(disabled()).toBeTrue();
    page.fill({ password: 'Secret-1', confirmPassword: 'Secret-12' });
    expect(disabled()).toBeTrue();
    expect(page.text('.field-error')).toBe('The passwords are not the same.');
    page.submit();
    http.expectNone(registerUrl);
    page.fill({ confirmPassword: 'Secret-1' });
    expect(disabled()).toBeFalse();
    expect(page.el('.field-error')).toBeNull();
  });

  // The API counts bytes: past 72 its hash would ignore the rest
  it('refuses a password over 72 bytes, however few characters that is', () => {
    const fill = (password: string) => page.fill({ ...valid, password, confirmPassword: password });
    fill('Secret-1' + 'a'.repeat(64));
    expect(page.submitButton()?.disabled).toBeFalse();
    fill('Secret-1' + 'a'.repeat(65));
    expect(page.submitButton()?.disabled).toBeTrue();
    expect(page.text('.field-error')).toBe('That password is too long. Use a shorter one.');
    // Lacks parts as well, but isn't asked for more
    fill('a'.repeat(73));
    expect(page.text('.field-error')).toBe('That password is too long. Use a shorter one.');
    expect(page.text('.password-rule')).toBe('');
    fill('Secret-1' + 'ж'.repeat(33));
    expect(page.submitButton()?.disabled).toBeTrue();
    fill('Secret-1' + 'ж'.repeat(32));
    expect(page.submitButton()?.disabled).toBeFalse();
  });

  it('sends the trimmed address and the password, then opens Check your email without signing in', async () => {
    const written = recordStorageWrites();
    page.fill({ ...valid, email: ' Jane@Example.com ' });
    page.submit();
    const req = http.expectOne(registerUrl);
    expect(req.request.body).toEqual({ email: 'Jane@Example.com', password: 'My secret 1' });
    // The API answers with the address as it keeps it
    req.flush({ verificationRequired: true, email: 'jane@example.com' }, { status: 201, statusText: 'Created' });
    await page.settle();
    expect(TestBed.inject(PendingEmail).get()).toBe('jane@example.com');
    expect(navigate).toHaveBeenCalledOnceWith(['/verify-email']);
    expect(TestBed.inject(AuthService).hasSession()).toBeFalse();
    // Ionic keeps this page behind the next one
    expect([page.field('password')?.value, page.field('confirmPassword')?.value]).toEqual(['', '']);
    expect(page.isLocked()).toBeFalse();
    expect(written()).not.toContain('My secret 1');
  });

  it("can't be used while the request is running", () => {
    register();
    expect(page.isLocked()).toBeTrue();
    page.submit();
    http.expectNone(registerUrl);
  });

  for (const [name, status, body, message] of [
    ['an address that has an account', 409, { message: 'Email already exists' }, 'This email already has an account. Log in instead.'],
    ['a password the API refuses', 400, { message: ['password is too long'] }, 'Use a password of 8 to 72 characters, with an uppercase letter, a lowercase letter, a digit and a symbol or a space.'],
    ['an address the API refuses', 400, { message: ['email must be an email'] }, 'Enter a valid email address.'],
    ['too many tries', 429, { retryAfterSeconds: 40 }, 'Too many tries. Try again in 40 s.'],
    ['a lost connection', 0, {}, 'No connection. Check your internet and try again.'],
    ['a mail that could not be sent', 503, {}, "We couldn't send the email. Try again in a moment."],
    ['a server error', 500, {}, 'Something went wrong. Please try again.'],
    ['a refusal that is not the closed switch', 403, {}, 'Something went wrong. Please try again.'],
  ] as const) {
    it(`explains ${name}, and can be used again`, async () => {
      const req = register();
      if (status === 0) req.error(new ProgressEvent('offline'));
      else req.flush(body, { status, statusText: 'Error' });
      await page.settle();
      expect(page.text('.field-error[role="alert"]')).toBe(message);
      expect(page.field('password')?.value).toBe('My secret 1');
      expect(navigate).not.toHaveBeenCalled();
      expect(TestBed.inject(PendingEmail).get()).toBeNull();
      expect(page.isLocked()).toBeFalse();
    });
  }

  describe('whether registration is open', () => {
    const expectForm = () => {
      expect(page.text('h1')).toBe('Create account');
      expect(page.text('.auth-tagline')).toBe('Start tracking with LiftBig Macros.');
      expect(page.inputs().length).toBe(3);
      expect(page.el('.registration-spinner')).toBeNull();
    };
    const expectClosed = () => {
      expect(page.text('h1')).toBe('Registration is closed');
      expect(page.text('.auth-tagline[role="alert"]')).toBe(
        "We aren't taking new accounts for now. If you already have one, you can still log in.",
      );
      expect(page.text('a[href="/login"]')).toBe('Log in');
      expect(page.el('form, ion-input, ion-spinner, .field-error')).toBeNull();
    };

    it('shows the heading and a named spinner, and no form, until the API answers', async () => {
      create();
      const expectAsking = () => {
        expect(page.text('h1')).toBe('Create account');
        expect(page.el('ion-spinner')?.getAttribute('aria-label')).toBe('Checking whether registration is open');
        expect(page.el('form, ion-input, .auth-tagline')).toBeNull();
      };
      expectAsking();
      const question = enter();
      expectAsking();
      question.flush({ open: true });
      await page.settle();
      expectForm();
    });

    it('says that registration is closed instead of the form', async () => {
      enter().flush({ open: false });
      await page.settle();
      expectClosed();
    });

    for (const [name, status] of [
      ['a lost connection', 0],
      ['a server error', 500],
    ] as const) {
      it(`shows the form after ${name}, as the API still decides`, async () => {
        const question = enter();
        if (status === 0) question.error(new ProgressEvent('offline'));
        else question.flush({}, { status, statusText: 'Error' });
        await page.settle();
        expectForm();
        expect(page.el('.field-error')).toBeNull();
      });
    }

    it('asks each time the page is entered, and keeps what was typed while it stays open', async () => {
      page.fill(valid);
      enter().flush({ open: true });
      await page.settle();
      expectForm();
      expect(page.field('email')?.value).toBe(valid.email);
      enter().flush({ open: false });
      await page.settle();
      expectClosed();
      enter().flush({ open: true });
      await page.settle();
      expectForm();
      expect(page.inputs().map((i) => i.value)).toEqual(['', '', '']);
    });

    it('turns to closed when the switch closes while the form is open, and drops what was typed', async () => {
      page.click('.password-toggle');
      register().flush(
        { statusCode: 403, code: 'REGISTRATION_CLOSED', message: 'Registration is closed.' },
        { status: 403, statusText: 'Forbidden' },
      );
      await page.settle();
      expectClosed();
      expect(navigate).not.toHaveBeenCalled();
      expect(TestBed.inject(PendingEmail).get()).toBeNull();

      enter().flush({ open: true });
      await page.settle();
      expect(page.inputs().map((i) => [i.type, i.value])).toEqual([
        ['email', ''],
        ['password', ''],
        ['password', ''],
      ]);
      expect(page.el('.field-error')).toBeNull();
    });

    it('drops the question of a page that was left, entered again or destroyed', () => {
      const left = enter();
      fixture.componentInstance.ionViewDidLeave();
      expect(left.cancelled).toBeTrue();

      const earlier = enter();
      const later = enter();
      expect(earlier.cancelled).toBeTrue();
      expect(later.cancelled).toBeFalse();

      fixture.destroy();
      expect(later.cancelled).toBeTrue();
    });
  });
});

@Component({ template: '<ion-app><ion-router-outlet></ion-router-outlet></ion-app>', imports: [IonicModule] })
class OutletComponent {}

@Component({ template: '' })
class OtherPage {}

// Ionic's own outlet, which keeps a page behind the next one
describe('RegisterPage in the Ionic outlet', () => {
  it('asks again when the user comes back to the kept page', async () => {
    TestBed.configureTestingModule({
      imports: [IonicModule.forRoot({ animated: false })],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'register', component: RegisterPage },
          { path: 'other', component: OtherPage },
        ]),
        { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const nav = TestBed.inject(NavController);
    const fixture = TestBed.createComponent(OutletComponent);
    fixture.autoDetectChanges();
    const { el, settle } = pageDriver(fixture);
    // Ionic tells a page it was entered or left some frames after the navigation
    const until = async (done: () => boolean) => {
      const end = Date.now() + 2000;
      while (!done() && Date.now() < end) await new Promise(requestAnimationFrame);
      expect(done()).toBeTrue();
    };
    const answer = async (open: boolean) => {
      const questions: TestRequest[] = [];
      await until(() => questions.push(...http.match('/api/auth/registration')) > 0);
      expect(questions.length).toBe(1);
      questions[0].flush({ open });
      await settle();
    };

    await nav.navigateForward('/register');
    await answer(true);
    const kept = el('app-register');
    expect(el('app-register form')).toBeTruthy();

    await nav.navigateForward('/other');
    await until(() => kept!.classList.contains('ion-page-hidden'));
    http.expectNone('/api/auth/registration');
    await nav.navigateBack('/register');
    await answer(false);
    expect(el('app-register')).toBe(kept);
    expect(el('app-register form')).toBeNull();
    http.verify();
  });
});
