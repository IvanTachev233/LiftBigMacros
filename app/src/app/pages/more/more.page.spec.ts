import { TestBed, fakeAsync, flushMicrotasks } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { AlertController } from '@ionic/angular';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { MorePage } from './more.page';
import { moreProviders } from './more.testing';

describe('MorePage', () => {
  function create() {
    TestBed.configureTestingModule({ providers: moreProviders });
    const auth = TestBed.inject(AuthService);
    auth.setSession(fakeToken({ email: 'jane@example.com' }), 'r1');
    const fixture = TestBed.createComponent(MorePage);
    fixture.detectChanges();
    const el = <T = HTMLElement>(selector: string) =>
      (fixture.nativeElement as HTMLElement).querySelector(selector) as T | null;
    const http = TestBed.inject(HttpTestingController);
    const email = () => {
      fixture.detectChanges();
      return el('.email')?.textContent?.trim();
    };
    return { fixture, auth, el, http, email };
  }

  describe('the address', () => {
    it("is the token's until the API answers, then the API's, asked for once with the token", () => {
      const { http, email } = create();
      expect(email()).toBe('jane@example.com');
      const req = http.expectOne('/api/users/me');
      expect(req.request.method).toBe('GET');
      expect(req.request.headers.get('Authorization')).toBe(`Bearer ${fakeToken({ email: 'jane@example.com' })}`);
      req.flush({ id: 'u1', email: 'jane.new@example.com' });
      expect(email()).toBe('jane.new@example.com');
      http.verify();
    });

    it("stays the token's when the request fails on the network", () => {
      const { auth, http, email } = create();
      http.expectOne('/api/users/me').error(new ProgressEvent('offline'));
      expect(email()).toBe('jane@example.com');
      expect(auth.hasSession()).toBeTrue();
    });

    it('is not taken from an answer about someone who is no longer signed in', () => {
      const { auth, http, email } = create();
      const req = http.expectOne('/api/users/me');
      auth.setSession(fakeToken({ id: 'u2', email: 'sam@example.com' }), 'r2');
      req.flush({ id: 'u1', email: 'jane.new@example.com' });
      expect(email()).toBe('sam@example.com');
    });

    it('goes with the session when the API refuses both the token and its renewal', fakeAsync(() => {
      const { auth, http, email } = create();
      const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      const alertCreate = spyOn(TestBed.inject(AlertController), 'create').and.resolveTo({
        present: () => Promise.resolve(),
        onDidDismiss: () => Promise.resolve({}),
      } as unknown as HTMLIonAlertElement);
      const unauthorized = { status: 401, statusText: 'Unauthorized' };
      http.expectOne('/api/users/me').flush({}, unauthorized);
      http.expectOne('/api/auth/refresh').flush({}, unauthorized);
      flushMicrotasks();
      expect(auth.hasSession()).toBeFalse();
      expect(email()).toBe('');
      expect(alertCreate).toHaveBeenCalledOnceWith(jasmine.objectContaining({ header: 'Your session ended' }));
      expect(navigate).toHaveBeenCalledOnceWith(['/login'], { replaceUrl: true });
    }));
  });

  afterEach(clearStoredSession);

  it('has the large title and the signed-in email', () => {
    const { el } = create();
    expect(el('app-large-title ion-title')?.textContent?.trim()).toBe('More');
    expect(el('.email')?.textContent?.trim()).toBe('jane@example.com');
  });

  it('shows the new email after someone else signs in', () => {
    const { fixture, auth, el } = create();
    auth.setSession(fakeToken({ id: 'u2', email: 'sam@example.com' }), 'r2');
    fixture.detectChanges();
    expect(el('.email')?.textContent?.trim()).toBe('sam@example.com');
  });

  it('opens a page of its own from each row', () => {
    const { fixture } = create();
    const rows = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('a.setting-row'));
    expect(rows.map((row) => [row.textContent?.trim(), row.getAttribute('href')])).toEqual([
      ['Account', '/more/account'],
      ['Body data', '/more/body-data'],
      ['Appearance', '/more/appearance'],
      ['Dashboard', '/dashboard'],
      ['Nutrition targets', '/more/nutrition-targets'],
      ['Import', '/more/import'],
      ['Export', '/more/export'],
      ['About and credits', '/more/about'],
    ]);
  });

  it('opens the Dashboard to be edited', () => {
    const { el } = create();
    const navigate = spyOn(TestBed.inject(Router), 'navigateByUrl').and.resolveTo(true);
    el('a[href="/dashboard"]')!.click();
    expect(navigate.calls.mostRecent().args[1]!.state).toEqual({ edit: true });
  });
});
