import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { NavController, ToastController } from '@ionic/angular';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { pageDriver } from '../../shared/page.testing';
import { DeleteAccountPage } from './delete-account.page';
import { moreProviders } from './more.testing';

describe('DeleteAccountPage', () => {
  let page: ReturnType<typeof pageDriver>;
  let http: HttpTestingController;
  let auth: AuthService;
  let toast: jasmine.Spy;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: moreProviders });
    spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    toast = spyOn(TestBed.inject(ToastController), 'create').and.resolveTo({
      present: () => Promise.resolve(),
    } as unknown as HTMLIonToastElement);
    auth = TestBed.inject(AuthService);
    auth.setSession(fakeToken({ email: 'jane@example.com' }), 'r1');
    http = TestBed.inject(HttpTestingController);
    page = pageDriver(TestBed.createComponent(DeleteAccountPage));
    await page.settle();
  });

  afterEach(() => {
    http.verify();
    clearStoredSession();
  });

  const button = () => page.el<HTMLIonButtonElement>('ion-button.delete')!;
  const remove = (email = 'jane@example.com') => {
    page.fill({ email });
    page.click('ion-button.delete');
    return http.expectOne({ method: 'DELETE', url: '/api/users/me' });
  };

  it('says what is lost, and offers the export first', () => {
    expect(page.text('.warning')).toBe('This deletes your account and everything in it.');
    expect(page.text('.consequence')).toContain("This can't be undone.");
    expect(page.text('a.setting-row')).toBe('Export your data first');
    expect(page.el('a.setting-row')!.getAttribute('href')).toBe('/more/export');
    expect(page.field('email')!.label).toBe('Type your email to confirm');
    expect(page.field('email')!.placeholder).toBe('jane@example.com');
  });

  it("can't be used before the account's own address is typed", () => {
    expect(button().disabled).toBeTrue();
    for (const typed of ['jane@example', 'sam@example.com', ' ']) {
      page.fill({ email: typed });
      expect(button().disabled).withContext(typed).toBeTrue();
      page.click('ion-button.delete');
    }
    http.expectNone('/api/users/me');
    page.fill({ email: ' Jane@Example.com ' });
    expect(button().disabled).toBeFalse();
  });

  it('deletes the account, signs out and says so', async () => {
    const req = remove(' Jane@Example.com ');
    expect(req.request.body).toEqual({ email: 'Jane@Example.com' });
    req.flush(null, { status: 204, statusText: 'No Content' });
    await page.settle();
    expect(auth.hasSession()).toBeFalse();
    expect(toast).toHaveBeenCalledOnceWith(jasmine.objectContaining({ message: 'Account deleted' }));
  });

  it("can't be sent twice or changed while it runs", async () => {
    const req = remove();
    expect(button().disabled).toBeTrue();
    expect(button().querySelector('ion-spinner')).not.toBeNull();
    expect(page.el('ion-content')!.hasAttribute('inert')).toBeTrue();
    expect(page.el<HTMLIonButtonElement>('ion-button.keep')!.disabled).toBeTrue();
    page.click('ion-button.delete');
    http.expectNone('/api/users/me');
    req.flush({}, { status: 500, statusText: 'Error' });
    await page.settle();
    expect(page.text('.field-error')).toBe('Something went wrong. Please try again.');
    expect(button().disabled).toBeFalse();
    expect(auth.hasSession()).toBeTrue();
    expect(toast).not.toHaveBeenCalled();
  });

  it('says when there is no connection', async () => {
    remove().error(new ProgressEvent('offline'));
    await page.settle();
    expect(page.text('.field-error')).toBe('Deleting needs a connection. Check your internet and try again.');
    expect(auth.hasSession()).toBeTrue();
  });

  it('goes back to Account when the account is kept', () => {
    const back = spyOn(TestBed.inject(NavController), 'navigateBack').and.resolveTo(true);
    page.click('ion-button.keep');
    expect(back).toHaveBeenCalledOnceWith('/more/account');
  });
});
