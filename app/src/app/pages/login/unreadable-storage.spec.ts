import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { SECURE_STORAGE, SecureStorageLike } from '../../core/native';
import { pageDriver } from '../../shared/page.testing';
import { LoginPage } from './login.page';

const MESSAGE = 'There was an issue. Please try again.';

describe('Login after secure storage could not be read', () => {
  let secure: jasmine.SpyObj<SecureStorageLike>;
  let auth: AuthService;
  let http: HttpTestingController;
  let page: ReturnType<typeof pageDriver>;

  beforeEach(() => {
    secure = jasmine.createSpyObj<SecureStorageLike>('secureStorage', ['getItem', 'setItem', 'removeItem']);
    secure.getItem.and.resolveTo(null);
    secure.setItem.and.resolveTo();
    secure.removeItem.and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: SECURE_STORAGE, useValue: secure },
      ],
    });
    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
    spyOn(TestBed.inject(Router), 'navigateByUrl').and.resolveTo(true);
    spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
  });

  afterEach(() => {
    http.verify();
    clearStoredSession();
  });

  const open = async () => {
    await auth.restore();
    const fixture = TestBed.createComponent(LoginPage);
    page = pageDriver(fixture);
    await page.settle();
  };

  it('says that there was an issue', async () => {
    secure.getItem.and.rejectWith(new Error('no key'));
    await open();
    expect(auth.hasSession()).toBeFalse();
    expect(page.text('[role="alert"]')).toBe(MESSAGE);
  });

  it('says nothing when there was simply no session', async () => {
    await open();
    expect(secure.getItem).toHaveBeenCalled();
    expect(page.el('[role="alert"]')).toBeNull();
  });

  it('says it no more once someone has logged in, also after signing out again', async () => {
    secure.getItem.and.rejectWith(new Error('no key'));
    await open();
    page.fill({ email: 'jane@example.com', password: 'my secret' });
    page.submit();
    http
      .expectOne('/api/auth/login')
      .flush({ access_token: fakeToken(), refresh_token: 'r1', user: { id: 'u1', email: 'jane@example.com' } });
    await page.settle();
    expect(page.el('[role="alert"]')).toBeNull();

    auth.logout();
    http.expectOne('/api/auth/logout').flush(null);
    await page.settle();
    expect(page.el('[role="alert"]')).toBeNull();
  });
});
