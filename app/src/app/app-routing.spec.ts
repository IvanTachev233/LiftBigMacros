import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { ModalController } from '@ionic/angular';
import { routes } from './app-routing.module';
import { authInterceptor } from './core/auth.interceptor';
import { AuthService } from './core/auth.service';
import { clearStoredSession, fakeToken } from './core/auth.testing';
import { answerBodyData } from './core/body-data.testing';
import { LibraryPage } from './pages/library/library.page';
import { RegisterPage } from './pages/register/register.page';
import { pageDriver, recordStorageWrites } from './shared/page.testing';

/** The app's own routes, guards and pages; only the API is faked */
describe('App navigation', () => {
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

  afterEach(() => {
    http.verify();
    clearStoredSession();
  });

  const page = () => pageDriver(harness.fixture);
  const url = () => TestBed.inject(Router).url;
  const el = (selector: string) => page().el(selector);
  // The guard's question; without body data is body-data.guard.spec.ts
  const settle = () => {
    answerBodyData(http);
    return page().settle();
  };
  /** Signing in waits for the answer, and asks a moment after it was accepted */
  const settleSignedIn = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    await settle();
  };
  const open = async (to: string) => {
    await harness.navigateByUrl(to);
    await settle();
  };
  const noContent = { status: 204, statusText: 'No Content' };
  const signedIn = () => ({
    access_token: fakeToken(),
    refresh_token: 'r1',
    user: { id: 'u1', email: 'jane@example.com' },
  });
  /** Opens a page from Login's links, as a visitor does */
  const openFromLogin = async (href: string) => {
    await open('/login');
    el(`app-login a[href="${href}"]`)!.click();
    await settle();
  };
  const register = async () => {
    await openFromLogin('/register');
    // The harness has Angular's outlet, which doesn't tell a page it was entered
    (harness.routeDebugElement!.componentInstance as RegisterPage).ionViewWillEnter();
    http.expectOne('/api/auth/registration').flush({ open: true });
    await settle();
    page().fill({ email: 'jane@example.com', password: 'My secret 1', confirmPassword: 'My secret 1' });
    page().submit();
    http
      .expectOne('/api/auth/register')
      .flush({ verificationRequired: true, email: 'jane@example.com' }, { status: 201, statusText: 'Created' });
    await settle();
  };

  // Confirming an address has nothing to show before one was given; /sign-in
  // was the address of an earlier version
  for (const path of [
    '/',
    '/dashboard',
    '/log',
    '/charts/expenditure',
    '/charts/weight-trend',
    '/charts/scale-weight',
    '/charts/energy-balance',
    '/charts/goal-progress',
    '/charts/macros',
    '/habits/weigh-ins',
    '/habits/food-logging',
    '/nutrition',
    '/nutrition/ironMg',
    '/library',
    '/library/foods/new',
    '/library/foods/f1',
    '/library/recipes/new',
    '/library/recipes/r1',
    '/plan',
    '/plan/new-goal',
    '/plan/edit-goal',
    '/plan/goals/2026-12-01',
    '/more',
    '/more/account',
    '/more/delete-account',
    '/more/body-data',
    '/more/appearance',
    '/more/nutrition-targets',
    '/more/import',
    '/more/export',
    '/more/about',
    '/check-in',
    '/no-such-page',
    '/verify-email',
    '/sign-in',
  ]) {
    it(`sends a signed-out visitor from ${path} to Login`, async () => {
      await open(path);
      expect(url()).toBe('/login');
      expect(el('app-login')).toBeTruthy();
      expect(el('ion-tab-bar')).toBeNull();
    });
  }

  for (const [path, tag] of [
    ['/login', 'app-login'],
    ['/register', 'app-register'],
    ['/forgot-password', 'app-forgot-password'],
  ]) {
    it(`opens ${path} for a signed-out visitor, without a tab bar`, async () => {
      await open(path);
      // What a page asks for at once is its own spec's
      if (path.startsWith('/plan/')) http.match(() => true);
      expect(url()).toBe(path);
      expect(el(tag)).toBeTruthy();
      expect(el('ion-tab-bar')).toBeNull();
    });
  }

  for (const [from, to, tag] of [
    ['/', '/dashboard', 'app-dashboard'],
    ['/dashboard', '/dashboard', 'app-dashboard'],
    ['/log', '/log', 'app-log'],
    ['/library', '/library', 'app-library'],
    ['/plan', '/plan', 'app-plan'],
    ['/more', '/more', 'app-more'],
    ['/no-such-page', '/dashboard', 'app-dashboard'],
    // Signed in, the account screens have nothing to do
    ['/login', '/dashboard', 'app-dashboard'],
    ['/register', '/dashboard', 'app-dashboard'],
    ['/verify-email', '/dashboard', 'app-dashboard'],
    ['/forgot-password', '/dashboard', 'app-dashboard'],
  ]) {
    it(`takes a signed-in user from ${from} to ${to}, with the tab bar`, async () => {
      TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
      await open(from);
      if (to === '/more') http.expectOne('/api/users/me').flush({ id: 'u1', email: 'jane@example.com' });
      expect(url()).toBe(to);
      expect(el(tag)).toBeTruthy();
      expect(el('ion-tab-bar')).toBeTruthy();
    });
  }

  for (const [path, tag] of [
    ['/charts/expenditure', 'app-expenditure'],
    ['/charts/weight-trend', 'app-weight-trend'],
    ['/charts/scale-weight', 'app-scale-weight'],
    ['/charts/energy-balance', 'app-energy-balance'],
    ['/charts/goal-progress', 'app-goal-progress'],
    ['/charts/macros', 'app-macros-chart'],
    ['/habits/weigh-ins', 'app-habit'],
    ['/habits/food-logging', 'app-habit'],
    ['/nutrition', 'app-nutrition'],
    ['/nutrition/ironMg', 'app-nutrient'],
    ['/check-in', 'app-check-in'],
    ['/more/account', 'app-account'],
    ['/more/delete-account', 'app-delete-account'],
    ['/more/body-data', 'app-body-data'],
    ['/more/appearance', 'app-appearance'],
    ['/more/nutrition-targets', 'app-nutrition-targets'],
    ['/more/import', 'app-import'],
    ['/more/export', 'app-export'],
    ['/more/about', 'app-about'],
    ['/plan/new-goal', 'app-goal-setup'],
    ['/plan/edit-goal', 'app-goal-setup'],
    ['/plan/goals/2026-12-01', 'app-past-goal'],
  ]) {
    it(`opens ${path} for a signed-in user over the tabs, without the tab bar`, async () => {
      TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
      await open(path);
      // What a page asks for at once is its own spec's
      http.match(() => true);
      expect(url()).toBe(path);
      expect(el(tag)).toBeTruthy();
      expect(el('ion-tab-bar')).toBeNull();
    });
  }

  it('makes a new food over the tabs, and it is in Library at once', async () => {
    const values = { kcal: 370, proteinG: 13, fatG: 7, carbsG: 60 };
    const food = (id: string, name: string) => ({
      id,
      name,
      nutrition: { grams: 100, ...values },
      per100g: values,
      servings: [],
    });
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    await open('/library');
    // The harness has Angular's outlet, which doesn't tell a page it was entered
    (harness.routeDebugElement!.query(By.directive(LibraryPage)).componentInstance as LibraryPage).ionViewWillEnter();
    http.expectOne('/api/foods').flush([food('f1', 'Bread')]);
    await settle();
    page().click('app-library .new-item');
    await settle();
    expect(url()).toBe('/library/foods/new');
    expect(el('ion-tab-bar')).toBeNull();

    page().fill({ name: 'Apple', kcal: '370', proteinG: '13', fatG: '7', carbsG: '60' });
    page().click('ion-footer .btn-primary');
    http.expectOne({ method: 'POST', url: '/api/foods' }).flush(food('f2', 'Apple'));
    await settle();
    expect(url()).toBe('/library');
    const names = Array.from(harness.fixture.nativeElement.querySelectorAll('.food-name'), (e) => (e as Element).textContent);
    expect(names).toEqual(['Apple', 'Bread']);
  });

  it('opens a food by its address, loading it first', async () => {
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    await open('/library/foods/f1');
    http.expectOne('/api/foods').flush([]);
    await settle();
    expect(page().text('app-food-editor [role="alert"]')).toContain('no longer exists');
    expect(el('ion-tab-bar')).toBeNull();
  });

  it('logs in and lands on the Dashboard', async () => {
    const written = recordStorageWrites();
    await open('/');
    page().fill({ email: 'jane@example.com', password: 'my secret' });
    page().submit();
    http.expectOne('/api/auth/login').flush(signedIn());
    await settleSignedIn();
    expect(url()).toBe('/dashboard');
    expect(el('app-dashboard')).toBeTruthy();
    expect(el('ion-tab-bar')).toBeTruthy();
    expect(written()).toContain('refresh_token');
    expect(written()).not.toContain('my secret');
  });

  it('registers, confirms the address with the mailed code and lands on the Dashboard', async () => {
    const written = recordStorageWrites();
    await register();
    // Without the address: a reload would put it in the server's request log
    expect(url()).toBe('/verify-email');
    expect(page().text('.verify-address')).toBe('jane@example.com');

    page().fill({ code: '123456' });
    const req = http.expectOne('/api/auth/verify-email');
    expect(req.request.body).toEqual({ email: 'jane@example.com', code: '123456' });
    req.flush(signedIn());
    await settleSignedIn();
    expect(url()).toBe('/dashboard');
    expect(el('ion-tab-bar')).toBeTruthy();
    expect(sessionStorage.getItem('pending-email')).toBeNull();
    expect(written()).toContain('pending-email');
    expect(written()).not.toContain('My secret 1');
  });

  it('sends a login with an unconfirmed address to confirm it', async () => {
    await open('/login');
    page().fill({ email: 'jane@example.com', password: 'my secret' });
    page().submit();
    http
      .expectOne('/api/auth/login')
      .flush({ code: 'EMAIL_NOT_VERIFIED', email: 'jane@example.com' }, { status: 403, statusText: 'Forbidden' });
    await settle();
    expect(url()).toBe('/verify-email');
    expect(page().text('.verify-address')).toBe('jane@example.com');
  });

  for (const [name, selector, to] of [
    ['Back', 'ion-back-button', '/login'],
    ['Use a different email', '.different-email', '/register'],
  ]) {
    it(`${name} on Check your email opens ${to} and forgets the address`, async () => {
      await register();
      expect(sessionStorage.getItem('pending-email')).toBe('jane@example.com');
      page().click(selector);
      await settle();
      expect(url()).toBe(to);
      expect(sessionStorage.getItem('pending-email')).toBeNull();
    });
  }

  it('resets a forgotten password and returns to Login, the address filled in and never in the URL', async () => {
    const written = recordStorageWrites();
    await open('/login');
    page().fill({ email: 'jane@example.com' });
    page().click('app-login a[href="/forgot-password"]');
    await settle();
    expect(url()).toBe('/forgot-password');
    expect(page().field('email')?.value).toBe('jane@example.com');
    page().submit();
    http.expectOne('/api/auth/forgot-password').flush(null, noContent);
    await settle();

    page().fill({ code: '123456', newPassword: 'New secret 1' });
    page().submit();
    http.expectOne('/api/auth/reset-password').flush(null, noContent);
    await settle();
    expect(url()).toBe('/login?passwordReset=1');
    expect(page().text('[role="status"]')).toBe('Password reset. Log in with your new password.');
    expect(page().field('email')?.value).toBe('jane@example.com');
    expect(page().field('password')?.value).toBe('');
    expect(TestBed.inject(AuthService).hasSession()).toBeFalse();
    expect(written()).not.toContain('New secret 1');
  });

  it('signs out from More to Login, and the tabs are closed again', async () => {
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    await open('/more/account');
    el('app-account .sign-out')!.click();
    http.expectOne('/api/auth/logout').flush(null, { status: 204, statusText: 'No Content' });
    await settle();
    expect(url()).toBe('/login');
    await open('/log');
    expect(url()).toBe('/login');
  });
});
