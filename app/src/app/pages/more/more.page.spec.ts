import { TestBed, fakeAsync, flushMicrotasks } from '@angular/core/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { AlertController, ModalController, NavController, ToastController } from '@ionic/angular';
import { authInterceptor } from '../../core/auth.interceptor';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { BodyDataService } from '../../core/body-data.service';
import { BODY_DATA, NO_BODY_DATA, expectBodyData } from '../../core/body-data.testing';
import { ThemeService } from '../../core/theme.service';
import { BottomSheetService } from '../../shared/ui/bottom-sheet.service';
import { FullModalService } from '../../shared/ui/full-modal.service';
import { BodyDataModalComponent } from './body-data-modal.component';
import { ChangePasswordSheetComponent } from './change-password-sheet.component';
import { MorePage } from './more.page';

describe('MorePage', () => {
  function create() {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
        // IonicModule.forRoot() provides it in the app
        { provide: ModalController, useValue: {} },
      ],
    });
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

  it('offers Dark, Light and System, with the current theme selected', () => {
    const { el } = create();
    const segment = el<HTMLIonSegmentElement>('ion-segment');
    expect(segment?.value).toBe('dark');
    const options = Array.from(segment?.querySelectorAll('ion-segment-button') ?? []).map((b) => b.textContent?.trim());
    expect(options).toEqual(['Dark', 'Light', 'System']);
  });

  it('applies the theme that is picked', () => {
    const { el } = create();
    const set = spyOn(TestBed.inject(ThemeService), 'set');
    el('ion-segment')?.dispatchEvent(new CustomEvent('ionChange', { detail: { value: 'light' } }));
    expect(set).toHaveBeenCalledOnceWith('light');
  });

  it('credits Open Food Facts and links to its licences and to the tool that takes its data over', () => {
    const { el } = create();
    const credit = el('.food-data')!;
    expect(credit.textContent!.replace(/\s+/g, ' ')).toContain(
      'Contains data from Open Food Facts, available under the Open Database License.',
    );
    expect(Array.from(credit.querySelectorAll('a'), (a) => a.getAttribute('href'))).toEqual([
      'https://world.openfoodfacts.org',
      'https://opendatacommons.org/licenses/odbl/1-0/',
      'https://opendatacommons.org/licenses/dbcl/1-0/',
      'https://github.com/IvanTachev233/LiftBigMacros/tree/main/api/src/products',
    ]);
    expect(Array.from(credit.querySelectorAll('a')).every((a) => a.target === '_blank')).toBeTrue();
  });

  describe('changing the password', () => {
    // Opens the sheet from its row; it closes with this role
    async function changePassword(role: string) {
      const { el } = create();
      const open = spyOn(TestBed.inject(BottomSheetService), 'open').and.resolveTo({ role });
      const present = jasmine.createSpy('present').and.resolveTo();
      const toast = spyOn(TestBed.inject(ToastController), 'create').and.resolveTo({
        present,
      } as unknown as HTMLIonToastElement);
      const row = el<HTMLButtonElement>('button.change-password')!;
      expect(row.textContent?.trim()).toBe('Change password');
      expect(row.nextElementSibling?.classList).toContain('sign-out');
      row.click();
      await new Promise((resolve) => setTimeout(resolve));
      expect(open).toHaveBeenCalledOnceWith(ChangePasswordSheetComponent, { label: 'Change password' });
      return { toast, present };
    }

    it('opens the sheet and says when the password is changed', async () => {
      const { toast, present } = await changePassword('confirm');
      expect(toast).toHaveBeenCalledOnceWith(jasmine.objectContaining({ message: 'Password changed' }));
      expect(present).toHaveBeenCalledTimes(1);
    });

    it('says nothing when the sheet is closed without a change', async () => {
      const { toast } = await changePassword('cancel');
      expect(toast).not.toHaveBeenCalled();
    });
  });

  describe('body data', () => {
    const shown = (fixture: ReturnType<typeof create>['fixture']) => {
      fixture.detectChanges();
      const rows = (fixture.nativeElement as HTMLElement).querySelectorAll('.body-data .setting-row:not(button)');
      return Array.from(rows, (row) => Array.from(row.children, (cell) => cell.textContent?.trim()));
    };

    it('shows the four values, and a saved change at once', () => {
      const { fixture, http } = create();
      TestBed.inject(BodyDataService).load().subscribe();
      expectBodyData(http).flush(BODY_DATA);
      expect(shown(fixture)).toEqual([
        ['Sex', 'Female'],
        ['Year of birth', '1986'],
        ['Height', '165.5 cm'],
        ['Activity level', 'Lightly active'],
      ]);

      const changed = { sex: 'MALE', yearOfBirth: 1987, heightCm: 180, activityLevel: 'VERY_ACTIVE' } as const;
      TestBed.inject(BodyDataService).save(changed).subscribe();
      expectBodyData(http, 'PUT').flush(changed);
      expect(shown(fixture)).toEqual([
        ['Sex', 'Male'],
        ['Year of birth', '1987'],
        ['Height', '180 cm'],
        ['Activity level', 'Very active'],
      ]);
    });

    it('opens the form that changes it, once there is something to change', () => {
      const { fixture, el, http } = create();
      const open = spyOn(TestBed.inject(FullModalService), 'open').and.resolveTo({ role: 'confirm' });
      expect(el('button.change-body-data')).toBeNull();
      TestBed.inject(BodyDataService).load().subscribe();
      expectBodyData(http).flush(BODY_DATA);
      fixture.detectChanges();
      el('button.change-body-data')!.click();
      expect(open).toHaveBeenCalledOnceWith(BodyDataModalComponent, { label: 'Body data' });
    });

    it('says when it could not be loaded, and tries again', () => {
      const { fixture, el, http } = create();
      TestBed.inject(BodyDataService).load().subscribe();
      expectBodyData(http).error(new ProgressEvent('offline'));
      fixture.detectChanges();
      expect(el('.body-data [role="alert"]')?.textContent).toContain("couldn't be loaded");
      el('.body-data .try-again')!.click();
      expectBodyData(http).flush(BODY_DATA);
      expect(shown(fixture).length).toBe(4);
      expect(el('.body-data [role="alert"]')).toBeNull();
    });

    it('opens the setup screen when trying again finds none', () => {
      const { fixture, el, http } = create();
      const navigateRoot = spyOn(TestBed.inject(NavController), 'navigateRoot').and.resolveTo(true);
      TestBed.inject(BodyDataService).load().subscribe();
      expectBodyData(http).error(new ProgressEvent('offline'));
      fixture.detectChanges();
      el('.body-data .try-again')!.click();
      expectBodyData(http).flush({}, NO_BODY_DATA);
      expect(navigateRoot).toHaveBeenCalledOnceWith('/setup');
    });
  });

  it('opens Trends until Dashboard has its cards', () => {
    const { el } = create();
    const link = el('a.trends')!;
    expect(link.textContent?.trim()).toBe('Trends');
    expect(link.getAttribute('href')).toBe('/trends');
  });

  it('has a link to the import', () => {
    const { el } = create();
    const link = el('a.import')!;
    expect(link.textContent?.trim()).toBe('Import from another app');
    expect(link.getAttribute('href')).toBe('/more/import');
  });

  it('signs out', () => {
    const { auth, el } = create();
    const logout = spyOn(auth, 'logout');
    const button = el<HTMLButtonElement>('button.sign-out');
    expect(button?.textContent?.trim()).toBe('Sign out');
    button?.click();
    expect(logout).toHaveBeenCalledTimes(1);
  });
});
