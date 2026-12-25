import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { AlertController } from '@ionic/angular';
import { authInterceptor } from '../../core/auth.interceptor';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { ConnectionService } from '../../core/connection.service';
import { SECURE_STORAGE } from '../../core/native';
import { pageDriver } from '../../shared/page.testing';
import { logProviders, putInModal } from '../log/log.testing';
import { QuickAddSheetComponent } from '../log/quick-add-sheet.component';
import { TabsPage } from './tabs.page';

describe('Without a connection', () => {
  afterEach(clearStoredSession);

  it('the tabs say that saving is not possible, until it is back', () => {
    TestBed.configureTestingModule({ imports: [TabsPage], providers: [provideRouter([])] });
    const connection = TestBed.inject(ConnectionService);
    const fixture = TestBed.createComponent(TabsPage);
    fixture.detectChanges();
    // Laid out as in Ionic's Angular ion-tabs, but outside it: another spec can
    // have defined the web component of that name, which the app leaves out and
    // which would hide what it holds until it is ready
    const tabs = document.createElement('div');
    tabs.style.cssText = 'position: fixed; inset: 0; z-index: 99999; display: flex; flex-direction: column';
    tabs.append(...Array.from((fixture.nativeElement as HTMLElement).querySelector('ion-tabs')!.children));
    document.body.append(tabs);
    // Always there, or a screen reader would not hear the text arrive
    const notice = () => tabs.querySelector<HTMLElement>('[role="status"]')!;
    const top = (el: Element) => el.getBoundingClientRect().top;
    const said = () => {
      fixture.detectChanges();
      return notice().textContent!.trim();
    };

    expect(said()).toBe('');
    expect(notice().offsetHeight).toBe(0);
    connection.offline.set(true);
    expect(said()).toBe("No connection. Saving isn't possible.");
    expect(notice().offsetHeight).toBeGreaterThan(0);
    // Ionic puts the tab bar first
    expect(top(notice())).toBeLessThan(top(tabs.querySelector('ion-tab-bar')!));
    // A full-screen page reaches down behind the bars, and must not cover it
    const page = document.createElement('div');
    page.style.cssText = 'position: absolute; inset: 0 0 -200px';
    tabs.querySelector('.tabs-inner')!.append(page);
    const { x, y, width, height } = notice().getBoundingClientRect();
    expect(notice().contains(document.elementFromPoint(x + width / 2, y + height / 2))).toBeTrue();
    connection.offline.set(false);
    expect(said()).toBe('');
    tabs.remove();
  });

  it('a save that fails says so and keeps what was typed', async () => {
    TestBed.configureTestingModule({ providers: logProviders });
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(QuickAddSheetComponent);
    Object.assign(fixture.componentInstance, { date: '2026-12-25', time: '08:05' });
    const { dismiss } = putInModal(fixture);
    const sheet = pageDriver(fixture);
    await sheet.settle();
    const typed = { name: 'Lunch out', kcal: '650' };
    sheet.fill(typed);
    sheet.submit();
    http.expectOne((req) => req.method === 'POST').error(new ProgressEvent('offline'));
    await sheet.settle();

    expect(sheet.text('.field-error')).toBe('Saving needs a connection. Check your internet and try again.');
    expect(sheet.field('name')!.value).toBe(typed.name);
    expect(sheet.field('kcal')!.value).toBe(typed.kcal);
    expect(dismiss).not.toHaveBeenCalled();
    http.verify();
  });

  for (const [when, exp] of [
    ['with a token that still works', 3600],
    ['with an access token that ran out', -3600],
  ] as const) {
    it(`the app opens signed in and stays so, ${when}`, async () => {
      const kept: Record<string, string> = {
        access_token: fakeToken({ exp: Math.floor(Date.now() / 1000) + exp }),
        refresh_token: 'r1',
      };
      const secure = jasmine.createSpyObj('secureStorage', ['setItem', 'removeItem']);
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(withInterceptors([authInterceptor])),
          provideHttpClientTesting(),
          provideRouter([]),
          { provide: SECURE_STORAGE, useValue: { ...secure, getItem: async (key: string) => kept[key] } },
        ],
      });
      const auth = TestBed.inject(AuthService);
      const http = TestBed.inject(HttpTestingController);
      const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      const alert = spyOn(TestBed.inject(AlertController), 'create');
      const noConnection = (url: string) => http.expectOne(url).error(new ProgressEvent('offline'));

      await auth.restore();
      let status: number | undefined;
      TestBed.inject(HttpClient)
        .get('/api/days/2026-12-25')
        .subscribe({ error: (error) => (status = error.status) });
      if (exp < 0) noConnection('/api/auth/refresh');
      noConnection('/api/days/2026-12-25');

      expect(status).toBe(0);
      expect(auth.hasSession()).toBeTrue();
      expect(auth.currentUser()?.email).toBe('jane@example.com');
      expect(secure.removeItem).not.toHaveBeenCalled();
      expect(navigate).not.toHaveBeenCalled();
      expect(alert).not.toHaveBeenCalled();
      http.verify();
    });
  }
});
