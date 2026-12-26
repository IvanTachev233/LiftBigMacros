import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { ModalController } from '@ionic/angular';
import { Observable } from 'rxjs';
import { routes } from '../app-routing.module';
import { pageDriver } from '../shared/page.testing';
import { authInterceptor } from './auth.interceptor';
import { AuthService } from './auth.service';
import { clearStoredSession, fakeToken } from './auth.testing';
import { BodyDataGuard } from './body-data.guard';
import { BODY_DATA, BODY_DATA_URL, NO_BODY_DATA, expectBodyData } from './body-data.testing';

/** The app's own routes, guards and pages; only the API is faked */
describe('Opening the app without body data', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideRouter(routes),
        // More asks for it, and only IonicModule.forRoot() provides it
        { provide: ModalController, useValue: {} },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
  });

  afterEach(clearStoredSession);

  const page = () => pageDriver(harness.fixture);
  const url = () => TestBed.inject(Router).url;
  const settle = () => page().settle();
  const signIn = () => TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
  const open = async (to: string) => {
    await harness.navigateByUrl(to);
    await settle();
  };
  const isAsked = () => http.match({ method: 'GET', url: BODY_DATA_URL }).length > 0;
  const openWithout = async (to: string) => {
    signIn();
    await open(to);
    expectBodyData(http).flush({}, NO_BODY_DATA);
    await settle();
  };

  for (const path of ['/', '/log', '/nutrition', '/charts/weight-trend', '/library', '/library/foods/new', '/more', '/setup']) {
    it(`takes the user from ${path} to the setup screen, without a tab bar`, async () => {
      await openWithout(path);
      expect(url()).toBe('/setup');
      expect(page().el('app-setup')).toBeTruthy();
      expect(page().el('ion-tab-bar')).toBeNull();
    });
  }

  it('keeps every page closed until it is saved, then opens the Dashboard and the rest', async () => {
    await openWithout('/log');
    for (const path of ['/nutrition', '/charts/weight-trend', '/log', '/more', '/library']) {
      await open(path);
      expect(url()).withContext(path).toBe('/setup');
    }

    page().click('app-setup [role="radio"]');
    page().fill({ yearOfBirth: '1986', heightCm: '165.5' });
    page().click('app-setup .activity-level [role="radio"]');
    page().click('app-setup .btn-primary');
    const req = expectBodyData(http, 'PUT');
    await open('/nutrition');
    expect(url()).toBe('/setup');
    req.flush(BODY_DATA);
    await settle();
    expect(url()).toBe('/dashboard');
    await open('/nutrition');
    expect(url()).toBe('/nutrition');
    expect(isAsked()).toBeFalse();
  });

  for (const status of [0, 401, 500, 503]) {
    it(`doesn't take a request that fails with ${status} for missing body data`, async () => {
      signIn();
      await open('/log');
      const req = expectBodyData(http);
      if (status === 401) {
        // Refused, and the renewal can't be reached: the session stays
        req.flush({}, { status, statusText: 'Unauthorized' });
        http.expectOne('/api/auth/refresh').error(new ProgressEvent('offline'));
      } else if (status) req.flush({}, { status, statusText: 'Error' });
      else req.error(new ProgressEvent('offline'));
      await settle();
      expect(url()).toBe('/log');
      expect(page().el('app-log')).toBeTruthy();
    });
  }

  it('opens at once, without waiting for the answer', async () => {
    signIn();
    await open('/log');
    expect(page().el('app-log')).toBeTruthy();
    expectBodyData(http).flush(BODY_DATA);
    await settle();
    expect(url()).toBe('/log');
  });

  it('asks again on the next tab after a failure, and not once it knows', async () => {
    signIn();
    await open('/log');
    expectBodyData(http).error(new ProgressEvent('offline'));
    await open('/library');
    expectBodyData(http).flush(BODY_DATA);
    await open('/nutrition');
    expect(isAsked()).toBeFalse();
    expect(url()).toBe('/nutrition');
  });

  it('finds out on the next tab, when it was opened without a connection', async () => {
    signIn();
    await open('/log');
    expectBodyData(http).error(new ProgressEvent('offline'));
    await open('/nutrition');
    expectBodyData(http).flush({}, NO_BODY_DATA);
    await settle();
    expect(url()).toBe('/setup');
  });

  describe('after signing in', () => {
    const logIn = async () => {
      await open('/login');
      page().fill({ email: 'jane@example.com', password: 'my secret' });
      page().submit();
      http.expectOne('/api/auth/login').flush({
        access_token: fakeToken(),
        refresh_token: 'r1',
        user: { id: 'u1', email: 'jane@example.com' },
      });
      await new Promise((resolve) => setTimeout(resolve));
    };

    it('waits for the answer, so that the Dashboard is not shown first', async () => {
      await logIn();
      expect(url()).toBe('/login');
      expectBodyData(http).flush({}, NO_BODY_DATA);
      await settle();
      expect(url()).toBe('/setup');
    });

    it('opens the Dashboard when the answer fails', async () => {
      await logIn();
      expectBodyData(http).error(new ProgressEvent('offline'));
      await settle();
      expect(url()).toBe('/dashboard');
    });

    it('gives up waiting after 5 seconds', fakeAsync(() => {
      signIn();
      spyOnProperty(TestBed.inject(Router), 'url').and.returnValue('/login');
      const allowed = jasmine.createSpy('allowed');
      const answer = TestBed.inject(BodyDataGuard).canActivate();
      (answer as Observable<unknown>).subscribe(allowed);
      expectBodyData(http);
      tick(4_999);
      expect(allowed).not.toHaveBeenCalled();
      tick(1);
      expect(allowed).toHaveBeenCalledOnceWith(true);
    }));
  });

  it('asks nothing for a signed-out visitor', async () => {
    await open('/setup');
    expect(url()).toBe('/login');
    await open('/log');
    expect(url()).toBe('/login');
    expect(isAsked()).toBeFalse();
  });

  it('keeps a user who has body data off the setup screen', async () => {
    signIn();
    await open('/setup');
    expectBodyData(http).flush(BODY_DATA);
    await settle();
    expect(url()).toBe('/dashboard');
  });
});
