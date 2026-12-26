import { ApplicationRef, importProvidersFrom } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { PASSWORD_RULE } from '../../core/account-form';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { pageDriver } from '../../shared/page.testing';
import { BottomSheetService } from '../../shared/ui/bottom-sheet.service';
import { ChangePasswordSheetComponent } from './change-password-sheet.component';

// Ionic's ModalController needs what forRoot() provides
const providers = [
  provideHttpClient(),
  provideHttpClientTesting(),
  provideRouter([]),
  importProvidersFrom(IonicModule.forRoot({ animated: false })),
];

describe('ChangePasswordSheetComponent', () => {
  let fixture: ComponentFixture<ChangePasswordSheetComponent>;
  let sheet: ReturnType<typeof pageDriver>;
  let auth: AuthService;
  let http: HttpTestingController;
  let modal: HTMLIonModalElement;
  let dismiss: jasmine.Spy;

  const url = '/api/users/me/password';
  const answer = {
    access_token: fakeToken({ jti: 'new' }),
    refresh_token: 'r2',
    user: { id: 'u1', email: 'jane@example.com' },
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers });
    spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    http = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
    auth.setSession(fakeToken(), 'r1');
    fixture = TestBed.createComponent(ChangePasswordSheetComponent);
    // Ionic puts the component inside the modal it opens
    const element = document.createElement('ion-modal');
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    Object.defineProperty(element, 'dismiss', { value: dismiss });
    element.append(fixture.nativeElement as HTMLElement);
    modal = element;
    sheet = pageDriver(fixture);
    await sheet.settle();
  });

  afterEach(() => {
    http.verify();
    clearStoredSession();
  });

  const button = () => sheet.el<HTMLIonButtonElement>('ion-button.btn-primary')!;
  const error = () => sheet.text('.field-error');
  const fill = (currentPassword: string, newPassword: string) => sheet.fill({ currentPassword, newPassword });
  const send = (currentPassword = 'Secret-1', newPassword = 'Another-2') => {
    fill(currentPassword, newPassword);
    sheet.click('ion-button.btn-primary');
    return http.expectOne(url);
  };
  const refuse = (status: number, body: object = {}) => {
    send().flush(body, { status, statusText: 'Error' });
    fixture.detectChanges();
  };

  it('has a current and a new password field, both hidden, and the rule', () => {
    expect(sheet.text('.sheet-title')).toBe('Change password');
    const fields = sheet.inputs();
    expect(fields.map((i) => i.label)).toEqual(['Current password', 'New password']);
    expect(fields.map((i) => i.type)).toEqual(['password', 'password']);
    expect(fields.map((i) => i.autocomplete)).toEqual(['current-password', 'new-password']);
    expect(sheet.text('.password-rule')).toBe(PASSWORD_RULE);
    expect(sheet.el('.password-rule')!.getAttribute('role')).toBe('status');
    expect(button().textContent!.trim()).toBe('Change password');
    expect(error()).toBeUndefined();
  });

  it('names the account for password managers, out of sight', () => {
    const username = sheet.el<HTMLInputElement>('form input[autocomplete="username"]')!;
    expect(username.value).toBe('jane@example.com');
    expect(username.hidden).toBeTrue();
  });

  it('shows and hides each password with its own button', () => {
    const toggles = Array.from<HTMLElement>(
      (fixture.nativeElement as HTMLElement).querySelectorAll('.password-toggle'),
    );
    const labels = () => toggles.map((t) => t.getAttribute('aria-label'));
    const types = () => sheet.inputs().map((i) => i.type);
    expect(labels()).toEqual(['Show current password', 'Show new password']);
    toggles[0].click();
    fixture.detectChanges();
    expect(types()).toEqual(['text', 'password']);
    expect(labels()).toEqual(['Hide current password', 'Show new password']);
    expect(toggles.map((t) => t.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
    toggles[0].click();
    toggles[1].click();
    fixture.detectChanges();
    expect(types()).toEqual(['password', 'text']);
  });

  it('says what the new password still needs', () => {
    fill('Secret-1', 'Another2');
    expect(sheet.text('.password-rule')).toBe('Your password still needs a symbol or a space.');
    fill('Secret-1', 'Another-2');
    expect(sheet.text('.password-rule')).toBe('Your password has all it needs.');
    fill('Secret-1', 'Another-2'.repeat(9));
    expect(error()).toBe('That password is too long. Use a shorter one.');
    expect(button().disabled).toBeTrue();
  });

  it('can be sent once there is a current password and the new one follows the rule', () => {
    expect(button().disabled).toBeTrue();
    fill('', 'Another-2');
    expect(button().disabled).toBeTrue();
    fill('old', 'another-2');
    expect(button().disabled).toBeTrue();
    sheet.submit();
    http.expectNone(url);
    // One from before the rule can be changed
    fill('old', 'Another-2');
    expect(button().disabled).toBeFalse();
  });

  it('sends both passwords, keeps the new session and closes', () => {
    const req = send();
    expect(req.request.body).toEqual({ currentPassword: 'Secret-1', newPassword: 'Another-2' });
    req.flush(answer);
    expect(auth.getToken()).toBe(answer.access_token);
    expect(modal.canDismiss).toBeTrue();
    expect(dismiss).toHaveBeenCalledOnceWith(true, 'confirm');
  });

  it("can't be used, sent twice or closed while a request runs", () => {
    const req = send();
    expect(sheet.el('form')!.hasAttribute('inert')).toBeTrue();
    expect(button().disabled).toBeTrue();
    expect(button().querySelector('ion-spinner')).not.toBeNull();
    // Closed now, it couldn't say how the change ended
    expect(modal.canDismiss).toBeFalse();
    sheet.submit();
    http.expectNone(url);

    req.flush({}, { status: 500, statusText: 'Error' });
    fixture.detectChanges();
    expect(sheet.el('form')!.hasAttribute('inert')).toBeFalse();
    expect(button().disabled).toBeFalse();
    expect(modal.canDismiss).toBeTrue();
  });

  it('stays open after a wrong current password, with the tries left', () => {
    const wrong = { code: 'WRONG_PASSWORD', message: 'Current password is incorrect' };
    refuse(403, { ...wrong, attemptsLeft: 2 });
    expect(error()).toBe('Your current password is incorrect. 2 tries left.');
    expect(sheet.el('.field-error')!.getAttribute('role')).toBe('alert');
    refuse(403, { ...wrong, attemptsLeft: 1 });
    expect(error()).toBe('Your current password is incorrect. 1 try left.');
    expect(dismiss).not.toHaveBeenCalled();
    expect(auth.getToken()).toBe(fakeToken());
  });

  it('puts the focus back in the current password after an error', async () => {
    const focus = jasmine.createSpy('focus').and.callFake(() => {
      // An inert field can't take it
      expect(sheet.el('form')!.hasAttribute('inert')).toBeFalse();
      return Promise.resolve();
    });
    Object.defineProperty(sheet.field('currentPassword'), 'setFocus', { value: focus });
    refuse(403, { code: 'WRONG_PASSWORD', attemptsLeft: 2 });
    await new Promise((resolve) => setTimeout(resolve));
    expect(focus).toHaveBeenCalledTimes(1);
  });

  it('says how long to wait after too many wrong passwords', () => {
    refuse(429, { message: 'Too many wrong passwords. Try again in 900 s.', retryAfterSeconds: 900 });
    expect(error()).toBe('Too many wrong passwords. Try again in 15 min.');
  });

  it('names the rule when the API refuses the new password', () => {
    refuse(400, { message: ['newPassword must contain a digit'] });
    expect(error()).toContain('Use a password of 8 to 72 characters');
  });

  it('says when there is no connection, or something else failed, and clears that on a retry', () => {
    send().error(new ProgressEvent('offline'));
    fixture.detectChanges();
    expect(error()).toBe('No connection. Check your internet and try again.');
    refuse(503);
    expect(error()).toBe('Something went wrong. Please try again.');
    const retry = send();
    expect(error()).toBeUndefined();
    retry.flush(answer);
  });

  it('closes without a confirmation when the user is signed out meanwhile', () => {
    const req = send();
    auth.logout();
    http.expectOne('/api/auth/logout').flush(null);
    fixture.detectChanges();
    expect(modal.canDismiss).toBeTrue();
    expect(dismiss.calls.allArgs()).toEqual([[undefined, 'cancel']]);
    req.flush(answer);
    expect(auth.hasSession()).toBeFalse();
  });
});

// The sheet in a real modal, as More opens it
describe('ChangePasswordSheetComponent in its modal', () => {
  let auth: AuthService;
  let http: HttpTestingController;
  let closed: Promise<{ role?: string }>;

  const modal = () => document.querySelector<HTMLIonModalElement>('ion-modal')!;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers });
    spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    http = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
    auth.setSession(fakeToken(), 'r1');
    const presented = new Promise((resolve) => {
      document.addEventListener('ionModalDidPresent', resolve, { once: true });
    });
    closed = TestBed.inject(BottomSheetService).open(ChangePasswordSheetComponent, { label: 'Change password' });
    await presented;
    await update();
  });

  afterEach(async () => {
    // A sheet that is still sliding out takes the focus and the taps of the next spec
    await closed;
    http.verify();
    clearStoredSession();
  });

  const update = async () => {
    TestBed.inject(ApplicationRef).tick();
    // ngModel joins its form a moment later
    await Promise.resolve();
  };
  const close = () => modal().querySelector<HTMLElement>('button.sheet-close')!.click();

  it('stays open while a request runs, and confirms when the password is changed', async () => {
    const values = { currentPassword: 'Secret-1', newPassword: 'Another-2' };
    for (const [name, value] of Object.entries(values)) {
      const input = modal().querySelector(`ion-input[name="${name}"]`)!;
      Object.assign(input, { value });
      input.dispatchEvent(new CustomEvent('ionInput', { detail: { value } }));
    }
    await update();
    // What Enter in a field presses
    modal().querySelector<HTMLButtonElement>('form button[type="submit"]')!.click();
    expect(await modal().dismiss(undefined, 'backdrop')).toBeFalse();

    http.expectOne('/api/users/me/password').flush({
      access_token: fakeToken({ jti: 'new' }),
      refresh_token: 'r2',
      user: { id: 'u1', email: 'jane@example.com' },
    });
    expect((await closed).role).toBe('confirm');
    expect(modal()).toBeNull();
  });

  it('gives the current password the focus after a wrong one', async () => {
    const [current, next] = Array.from(modal().querySelectorAll('ion-input'));
    current.value = 'Secret-1';
    next.value = 'Another-2';
    [current, next].forEach((input) => input.dispatchEvent(new CustomEvent('ionInput')));
    await update();
    modal().querySelector<HTMLButtonElement>('form button[type="submit"]')!.click();
    const wrong = { code: 'WRONG_PASSWORD', attemptsLeft: 2 };
    http.expectOne('/api/users/me/password').flush(wrong, { status: 403, statusText: 'Forbidden' });
    await update();
    const input = await current.getInputElement();
    if (document.activeElement !== input) {
      await new Promise((resolve) => input.addEventListener('focus', resolve, { once: true }));
    }
    expect(document.activeElement).toBe(input);
    close();
  });

  it('names the rule as the description of the new password', () => {
    const input = modal().querySelector('ion-input[name="newPassword"] input')!;
    const rule = document.getElementById(input.getAttribute('aria-describedby')!)!;
    expect(rule.textContent!.trim()).toBe(PASSWORD_RULE);
    close();
  });

  it('closes with its button', async () => {
    close();
    expect((await closed).role).toBe('cancel');
  });

  it('closes when the session ends', async () => {
    auth.logout();
    http.expectOne('/api/auth/logout').flush(null);
    await update();
    expect((await closed).role).toBe('cancel');
  });
});
