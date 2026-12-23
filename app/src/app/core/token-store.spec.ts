import { TestBed } from '@angular/core/testing';
import { clearStoredSession } from './auth.testing';
import { TokenStore } from './token-store';

describe('TokenStore', () => {
  let store: TokenStore;

  beforeEach(() => {
    clearStoredSession();
    store = TestBed.inject(TokenStore);
  });

  afterEach(clearStoredSession);

  it('stores and reads the access and refresh tokens in localStorage', async () => {
    await store.setAccessToken('a1');
    await store.setRefreshToken('r1');
    expect(localStorage.getItem('access_token')).toBe('a1');
    expect(localStorage.getItem('refresh_token')).toBe('r1');
    expect(await store.getAccessToken()).toBe('a1');
    expect(await store.getRefreshToken()).toBe('r1');
  });

  it('reads at once what another tab has stored', () => {
    expect(store.readNow()).toEqual({ accessToken: null, refreshToken: null });
    localStorage.setItem('access_token', 'a2');
    localStorage.setItem('refresh_token', 'r2');
    expect(store.readNow()).toEqual({ accessToken: 'a2', refreshToken: 'r2' });
  });

  it('clears both tokens and nothing else', async () => {
    localStorage.setItem('something-else', 'kept');
    await store.setAccessToken('a1');
    await store.setRefreshToken('r1');
    expect(localStorage.getItem('refresh_token')).toBe('r1');
    await store.clear();
    expect(localStorage.getItem('access_token')).toBeNull();
    expect(localStorage.getItem('refresh_token')).toBeNull();
    expect(localStorage.getItem('something-else')).toBe('kept');
    localStorage.removeItem('something-else');
  });

  describe('with localStorage blocked', () => {
    let calls: jasmine.Spy[];

    beforeEach(() => {
      calls = (['getItem', 'setItem', 'removeItem'] as const).map((method) =>
        spyOn(Storage.prototype, method).and.throwError(new DOMException('blocked', 'SecurityError')),
      );
    });

    // Unblocked again before the cleanup above runs
    afterEach(() => calls.forEach((spy) => spy.and.callThrough()));

    it('reads no tokens instead of rejecting the caller', async () => {
      expect(await store.getAccessToken()).toBeNull();
      expect(await store.getRefreshToken()).toBeNull();
      expect(calls[0]).toHaveBeenCalledTimes(2);
    });

    it('writes and clears without rejecting the caller', async () => {
      await expectAsync(store.setAccessToken('a1')).toBeResolved();
      await expectAsync(store.setRefreshToken('r1')).toBeResolved();
      await expectAsync(store.clear()).toBeResolved();
      expect(calls[1]).toHaveBeenCalledTimes(2);
      expect(calls[2]).toHaveBeenCalledTimes(2);
    });
  });
});
