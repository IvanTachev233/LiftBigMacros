import { TestBed, fakeAsync, flushMicrotasks } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthService } from './auth.service';
import { clearStoredSession, fakeToken } from './auth.testing';
import { SECURE_STORAGE, SecureStorageLike } from './native';
import { TokenStore } from './token-store';

describe('The tokens in the installed app', () => {
  let kept: Map<string, string>;
  let secure: jasmine.SpyObj<SecureStorageLike>;
  let store: TokenStore;

  beforeEach(() => {
    clearStoredSession();
    kept = new Map();
    secure = jasmine.createSpyObj<SecureStorageLike>('secureStorage', ['getItem', 'setItem', 'removeItem']);
    secure.getItem.and.callFake(async (key) => kept.get(key) ?? null);
    secure.setItem.and.callFake(async (key, value) => void kept.set(key, value));
    secure.removeItem.and.callFake(async (key) => void kept.delete(key));
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: SECURE_STORAGE, useValue: secure },
      ],
    });
    store = TestBed.inject(TokenStore);
  });

  afterEach(clearStoredSession);

  const inBrowserStorage = () => [localStorage.getItem('access_token'), localStorage.getItem('refresh_token')];

  it('are written to and read from secure storage, never localStorage', async () => {
    await store.setRefreshToken('r1');
    await store.setAccessToken('a1');
    expect([...kept]).toEqual([
      ['refresh_token', 'r1'],
      ['access_token', 'a1'],
    ]);
    expect(await store.getAccessToken()).toBe('a1');
    expect(await store.getRefreshToken()).toBe('r1');
    expect(inBrowserStorage()).toEqual([null, null]);
  });

  it('are both removed on clear', async () => {
    await store.setRefreshToken('r1');
    await store.setAccessToken('a1');
    await store.clear();
    expect(secure.removeItem).toHaveBeenCalledTimes(2);
    expect(kept.size).toBe(0);
  });

  it('are written and cleared one after another, in the order asked', fakeAsync(() => {
    const finish: (() => void)[] = [];
    const slow = () => new Promise<void>((resolve) => finish.push(resolve));
    secure.setItem.and.callFake(slow);
    secure.removeItem.and.callFake(slow);
    void store.setRefreshToken('r1');
    void store.setAccessToken('a1');
    void store.clear();

    flushMicrotasks();
    expect(secure.setItem.calls.allArgs()).toEqual([['refresh_token', 'r1']]);
    finish.shift()?.();
    flushMicrotasks();
    expect(secure.setItem.calls.mostRecent().args).toEqual(['access_token', 'a1']);
    expect(secure.removeItem).not.toHaveBeenCalled();
    finish.shift()?.();
    flushMicrotasks();
    // The refresh token first: it is the one that keeps the session
    expect(secure.removeItem.calls.allArgs()).toEqual([['refresh_token']]);
    finish.shift()?.();
    flushMicrotasks();
    expect(secure.removeItem.calls.mostRecent().args).toEqual(['access_token']);
  }));

  it('read as none when secure storage fails, and a failed write does not stop the next', async () => {
    secure.getItem.and.rejectWith(new Error('no key'));
    expect(await store.getAccessToken()).toBeNull();
    expect(await store.getRefreshToken()).toBeNull();

    secure.setItem.and.returnValues(Promise.reject(new Error('no key')), Promise.resolve());
    await expectAsync(store.setRefreshToken('r1')).toBeResolved();
    await expectAsync(store.setAccessToken('a1')).toBeResolved();
    expect(secure.setItem).toHaveBeenCalledWith('access_token', 'a1');

    secure.removeItem.and.rejectWith(new Error('no key'));
    await expectAsync(store.clear()).toBeResolved();
    expect(secure.removeItem).toHaveBeenCalledTimes(2);
  });

  describe('and the session', () => {
    let auth: AuthService;
    let http: HttpTestingController;

    beforeEach(() => {
      auth = TestBed.inject(AuthService);
      http = TestBed.inject(HttpTestingController);
      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    });

    afterEach(() => http.verify());

    it('comes back when the app opens again', async () => {
      kept.set('access_token', fakeToken()).set('refresh_token', 'r1');
      await auth.restore();
      expect(auth.hasSession()).toBeTrue();
      expect(auth.currentUser()?.email).toBe('jane@example.com');
    });

    it('is signed out, not an error, when secure storage cannot be read', async () => {
      kept.set('access_token', fakeToken()).set('refresh_token', 'r1');
      secure.getItem.and.rejectWith(new Error('no key'));
      await expectAsync(auth.restore()).toBeResolved();
      expect(secure.getItem).toHaveBeenCalled();
      expect(auth.hasSession()).toBeFalse();
    });

    it('is renewed into secure storage and gone from it after signing out', async () => {
      auth.setSession(fakeToken(), 'r1');
      auth.refresh().subscribe();
      const renewal = http.expectOne('/api/auth/refresh');
      expect(renewal.request.body).toEqual({ refresh_token: 'r1' });
      renewal.flush({ access_token: fakeToken({ jti: 'fresh' }), refresh_token: 'r2' });
      expect(await settled(() => kept.get('access_token') === fakeToken({ jti: 'fresh' }))).toBeTrue();
      expect(kept.get('refresh_token')).toBe('r2');
      expect(inBrowserStorage()).toEqual([null, null]);

      auth.logout();
      http.expectOne('/api/auth/logout').flush(null);
      expect(await settled(() => kept.size === 0)).toBeTrue();
      expect(auth.hasSession()).toBeFalse();
    });

    // There is no other tab, so what localStorage holds or loses says nothing
    it('takes nothing from localStorage', () => {
      auth.setSession(fakeToken(), 'r1');
      localStorage.setItem('refresh_token', 'someone-else');
      expect(store.readNow()).toEqual({ accessToken: null, refreshToken: null });
      auth.refresh().subscribe({ error: () => undefined });
      const renewal = http.expectOne('/api/auth/refresh');
      expect(renewal.request.body).toEqual({ refresh_token: 'r1' });
      renewal.flush({}, { status: 503, statusText: 'Unavailable' });

      localStorage.removeItem('refresh_token');
      window.dispatchEvent(new StorageEvent('storage', { key: null }));
      expect(auth.hasSession()).toBeTrue();
    });
  });
});

/** Waits for the queued writes, which nobody hands a promise out for; false after 20 turns */
async function settled(done: () => boolean): Promise<boolean> {
  for (let i = 0; i < 20 && !done(); i++) await Promise.resolve();
  return done();
}
