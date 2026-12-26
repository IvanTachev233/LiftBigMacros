import { TestBed, fakeAsync, flushMicrotasks } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { AlertController, NavController } from '@ionic/angular';
import { Observable } from 'rxjs';
import { AuthService, SessionChangedError } from './auth.service';
import { clearStoredSession, fakeToken } from './auth.testing';
import { ExportFileService } from './export-file.service';
import { PendingEmail } from './pending-email';
import { TokenStore } from './token-store';

describe('AuthService', () => {
  let auth: AuthService;
  let tokenStore: TokenStore;
  let http: HttpTestingController;
  let navigate: jasmine.Spy;
  // Spelled out: the app and the API share one address, the API under /api
  const api = '/api/auth';
  const noContent = { status: 204, statusText: 'No Content' };
  const unauthorized = { status: 401, statusText: 'Unauthorized' };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    auth = TestBed.inject(AuthService);
    tokenStore = TestBed.inject(TokenStore);
    http = TestBed.inject(HttpTestingController);
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
  });

  afterEach(() => {
    http.verify();
    clearStoredSession();
  });

  describe('restore', () => {
    it('signs in from a refresh token alone, even with no access token', async () => {
      spyOn(tokenStore, 'getAccessToken').and.resolveTo(null);
      spyOn(tokenStore, 'getRefreshToken').and.resolveTo('r1');
      await auth.restore();
      expect(auth.hasSession()).toBeTrue();
    });

    it('signs in with the last access token even if expired, while a refresh token exists', async () => {
      const expired = fakeToken({ exp: Math.floor(Date.now() / 1000) - 60 });
      spyOn(tokenStore, 'getAccessToken').and.resolveTo(expired);
      spyOn(tokenStore, 'getRefreshToken').and.resolveTo('r1');
      await auth.restore();
      expect(auth.hasSession()).toBeTrue();
      expect(auth.currentUser()?.email).toBe('jane@example.com');
    });

    it('stays signed out when there are no tokens', async () => {
      const read = spyOn(tokenStore, 'getRefreshToken').and.resolveTo(null);
      await auth.restore();
      expect(read).toHaveBeenCalled();
      expect(auth.hasSession()).toBeFalse();
    });

    it('resolves signed out when the token storage throws', async () => {
      const read = spyOn(Storage.prototype, 'getItem').and.throwError(new DOMException('blocked', 'SecurityError'));
      await expectAsync(auth.restore()).toBeResolved();
      expect(read).toHaveBeenCalled();
      expect(auth.hasSession()).toBeFalse();
    });

    it('keeps a session signed in while restoring was still reading storage', fakeAsync(() => {
      let stored!: (token: string) => void;
      spyOn(tokenStore, 'getAccessToken').and.returnValue(new Promise((resolve) => (stored = resolve)));
      spyOn(tokenStore, 'getRefreshToken').and.resolveTo('r-old');
      void auth.restore();
      auth.setSession('a-new', 'r-new');
      stored?.('a-old');
      flushMicrotasks();
      expect(auth.getToken()).toBe('a-new');
    }));
  });

  describe('logging in and confirming the address', () => {
    const answer = { access_token: 'a1', refresh_token: 'r1', user: { id: 'u1', email: 'jane@example.com' } };
    const ways = [
      {
        name: 'login',
        send: () => auth.login('jane@example.com', 'my secret'),
        url: `${api}/login`,
        body: { email: 'jane@example.com', password: 'my secret' },
        refusal: unauthorized,
      },
      {
        name: 'verifyEmail',
        send: () => auth.verifyEmail('jane@example.com', '123456'),
        url: `${api}/verify-email`,
        body: { email: 'jane@example.com', code: '123456' },
        refusal: { status: 400, statusText: 'Bad Request' },
      },
    ];

    for (const { name, send, url, body, refusal } of ways) {
      it(`${name} stores both tokens and takes the user from the answer`, () => {
        send().subscribe();
        const req = http.expectOne(url);
        expect(req.request.method).toBe('POST');
        expect(req.request.body).toEqual(body);
        req.flush(answer);
        expect(auth.getToken()).toBe('a1');
        // From the answer: this access token can't be read
        expect(auth.currentUser()).toEqual({ id: 'u1', email: 'jane@example.com' });
        expect(localStorage.getItem('access_token')).toBe('a1');
        expect(localStorage.getItem('refresh_token')).toBe('r1');
      });

      it(`${name} stays signed out when refused, passing the error on`, () => {
        let status = 0;
        send().subscribe({ error: (e) => (status = e.status) });
        http.expectOne(url).flush({}, refusal);
        expect(status).toBe(refusal.status);
        expect(auth.hasSession()).toBeFalse();
        expect(localStorage.getItem('refresh_token')).toBeNull();
      });
    }

    it('forgets the address waiting for its code, once confirmed', () => {
      const pending = TestBed.inject(PendingEmail);
      pending.set('jane@example.com');
      auth.verifyEmail('jane@example.com', '000000').subscribe({ error: () => undefined });
      http.expectOne(`${api}/verify-email`).flush({}, { status: 400, statusText: 'Bad Request' });
      expect(pending.get()).toBe('jane@example.com');
      auth.verifyEmail('jane@example.com', '123456').subscribe();
      http.expectOne(`${api}/verify-email`).flush(answer);
      expect(pending.get()).toBeNull();
    });
  });

  it('opens the Dashboard as the new root, so no account screen stays behind it', () => {
    const setDirection = spyOn(TestBed.inject(NavController), 'setDirection');
    const navigateByUrl = spyOn(TestBed.inject(Router), 'navigateByUrl').and.resolveTo(true);
    void auth.openDashboard();
    expect(setDirection.calls.mostRecent().args[0]).toBe('root');
    expect(navigateByUrl).toHaveBeenCalledOnceWith('/dashboard', { replaceUrl: true });
  });

  describe('requests that sign nobody in', () => {
    for (const { name, send, url, body, answer } of [
      {
        name: 'register',
        send: () => auth.register('jane@example.com', 'my secret'),
        url: `${api}/register`,
        body: { email: 'jane@example.com', password: 'my secret' },
        answer: { verificationRequired: true, email: 'jane@example.com' },
      },
      {
        name: 'resendVerification',
        send: () => auth.resendVerification('jane@example.com'),
        url: `${api}/resend-verification`,
        body: { email: 'jane@example.com' },
        answer: null,
      },
      {
        name: 'forgotPassword',
        send: () => auth.forgotPassword('jane@example.com'),
        url: `${api}/forgot-password`,
        body: { email: 'jane@example.com' },
        answer: null,
      },
      {
        name: 'resetPassword',
        send: () => auth.resetPassword('jane@example.com', '123456', 'new secret'),
        url: `${api}/reset-password`,
        body: { email: 'jane@example.com', code: '123456', newPassword: 'new secret' },
        answer: null,
      },
    ]) {
      it(name, () => {
        const answers: unknown[] = [];
        (send() as Observable<unknown>).subscribe((a) => answers.push(a));
        const req = http.expectOne(url);
        expect(req.request.method).toBe('POST');
        expect(req.request.body).toEqual(body);
        req.flush(answer);
        expect(answers).toEqual([answer]);
        expect(auth.hasSession()).toBeFalse();
        expect(localStorage.getItem('refresh_token')).toBeNull();
      });
    }
  });

  describe('logout', () => {
    it('calls the endpoint with the refresh token, clears the stored session and opens Login', () => {
      auth.setSession('a1', 'r1');
      TestBed.inject(PendingEmail).set('jane@example.com');
      auth.logout();
      const req = http.expectOne(`${api}/logout`);
      expect(req.request.body).toEqual({ refresh_token: 'r1' });
      req.flush(null, noContent);
      expect(auth.hasSession()).toBeFalse();
      expect(localStorage.getItem('access_token')).toBeNull();
      expect(localStorage.getItem('refresh_token')).toBeNull();
      expect(TestBed.inject(PendingEmail).get()).toBeNull();
      // Replaced, so Ionic drops the signed-in pages it would otherwise keep
      expect(navigate).toHaveBeenCalledWith(['/login'], { replaceUrl: true });
    });

    it('clears locally even when the endpoint call fails (offline)', () => {
      auth.setSession('a1', 'r1');
      auth.logout();
      http.expectOne(`${api}/logout`).error(new ProgressEvent('offline'));
      expect(auth.hasSession()).toBeFalse();
      expect(localStorage.getItem('refresh_token')).toBeNull();
    });
  });

  describe('setSession', () => {
    // If the app is closed between the two writes, a new refresh token with
    // the previous access token can be renewed; a replaced refresh token
    // would count as reuse and end the session
    it('stores the refresh token before the access token', () => {
      const setItem = spyOn(Storage.prototype, 'setItem');
      auth.setSession('a1', 'r1');
      expect(setItem.calls.allArgs()).toEqual([
        ['refresh_token', 'r1'],
        ['access_token', 'a1'],
      ]);
    });
  });

  describe('refresh', () => {
    it('stores the new pair', () => {
      const tokens: string[] = [];
      auth.setSession('a1', 'r1');
      auth.refresh().subscribe((t) => tokens.push(t));
      const req = http.expectOne(`${api}/refresh`);
      expect(req.request.body).toEqual({ refresh_token: 'r1' });
      req.flush({ access_token: 'a2', refresh_token: 'r2' });
      expect(tokens).toEqual(['a2']);
      expect(auth.getToken()).toBe('a2');
      expect(localStorage.getItem('refresh_token')).toBe('r2');
    });

    it('fails without a session, asking the API nothing', () => {
      let failed = false;
      auth.refresh().subscribe({ error: () => (failed = true) });
      expect(failed).toBeTrue();
      http.expectNone(`${api}/refresh`);
    });

    it('ignores an answer that arrives after signing out', () => {
      auth.setSession('a1', 'r1');
      auth.refresh().subscribe({ error: () => undefined });
      const req = http.expectOne(`${api}/refresh`);
      auth.logout();
      http.expectOne(`${api}/logout`).flush(null, noContent);
      req.flush({ access_token: 'a2', refresh_token: 'r2' });
      expect(auth.hasSession()).toBeFalse();
      expect(localStorage.getItem('refresh_token')).toBeNull();
    });

    it("never hands the old session's token to a refresh started after the session changed", () => {
      const seenA: string[] = [];
      const seenB: string[] = [];
      auth.setSession('a1', 'r1');
      auth.refresh().subscribe({ next: (t) => seenA.push(t), error: () => undefined });
      const reqA = http.expectOne((r) => r.url === `${api}/refresh` && r.body.refresh_token === 'r1');
      auth.logout();
      http.expectOne(`${api}/logout`).flush(null, noContent);
      auth.setSession('a9', 'r9');
      auth.refresh().subscribe({ next: (t) => seenB.push(t), error: () => undefined });
      const reqB = http.expectOne((r) => r.url === `${api}/refresh` && r.body.refresh_token === 'r9');
      reqA.flush({ access_token: 'aA2', refresh_token: 'rA2' });
      expect(seenA).toEqual([]);
      expect(seenB).toEqual([]);
      expect(auth.getToken()).toBe('a9');
      reqB.flush({ access_token: 'b2', refresh_token: 'r10' });
      expect(seenB).toEqual(['b2']);
      expect(auth.getToken()).toBe('b2');
      expect(localStorage.getItem('refresh_token')).toBe('r10');
    });

    it('starts a new refresh call after setSession replaces the pair mid-refresh', () => {
      auth.setSession('a1', 'r1');
      auth.refresh().subscribe({ error: () => undefined });
      const first = http.expectOne(`${api}/refresh`);
      auth.setSession('a9', 'r9');
      auth.refresh().subscribe();
      const second = http.expectOne(`${api}/refresh`);
      expect(second.request.body).toEqual({ refresh_token: 'r9' });
      first.flush({ access_token: 'aA2', refresh_token: 'rA2' });
      second.flush({ access_token: 'b2', refresh_token: 'r10' });
      expect(auth.getToken()).toBe('b2');
    });

    it("doesn't end a newer session when an older refresh answers 401", () => {
      auth.setSession('a1', 'r1');
      auth.refresh().subscribe({ error: () => undefined });
      const req = http.expectOne(`${api}/refresh`);
      auth.setSession('a9', 'r9');
      req.flush({}, unauthorized);
      expect(auth.getToken()).toBe('a9');
      expect(localStorage.getItem('refresh_token')).toBe('r9');
      expect(navigate).not.toHaveBeenCalled();
    });

    it('still opens Login when the "session ended" alert cannot be shown', fakeAsync(() => {
      spyOn(TestBed.inject(AlertController), 'create').and.rejectWith(new Error('no overlay'));
      auth.setSession(fakeToken(), 'r1');
      auth.refresh().subscribe({ error: () => undefined });
      http.expectOne(`${api}/refresh`).flush({}, unauthorized);
      flushMicrotasks();
      expect(navigate).toHaveBeenCalledWith(['/login'], { replaceUrl: true });
    }));
  });

  describe('changePassword', () => {
    const answer = {
      access_token: fakeToken({ jti: 'new' }),
      refresh_token: 'n1',
      user: { id: 'u1', email: 'jane@example.com' },
    };
    const change = () => {
      const done = jasmine.createSpy('done');
      const failed = jasmine.createSpy('failed');
      auth.changePassword('Secret-1', 'Another-2').subscribe({ next: done, error: failed });
      return { req: http.expectOne('/api/users/me/password'), done, failed };
    };

    beforeEach(() => auth.setSession(fakeToken(), 'r1'));

    it('sends both passwords and goes on with the new pair, stored too', () => {
      const { req, done } = change();
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ currentPassword: 'Secret-1', newPassword: 'Another-2' });
      req.flush(answer);
      expect(done).toHaveBeenCalledTimes(1);
      expect(auth.getToken()).toBe(answer.access_token);
      expect(tokenStore.readNow()).toEqual({ accessToken: answer.access_token, refreshToken: 'n1' });
    });

    it('takes the new pair when the session was renewed meanwhile', () => {
      const { req } = change();
      auth.setSession(fakeToken({ jti: 'renewed' }), 'r2');
      req.flush(answer);
      expect(tokenStore.readNow().refreshToken).toBe('n1');
    });

    it('does not sign in again when the answer comes after signing out', () => {
      const { req, done, failed } = change();
      auth.logout();
      http.expectOne(`${api}/logout`).flush(null, noContent);
      req.flush(answer);
      expect(done).not.toHaveBeenCalled();
      expect(failed).toHaveBeenCalledOnceWith(jasmine.any(SessionChangedError));
      expect(auth.hasSession()).toBeFalse();
      expect(tokenStore.readNow().refreshToken).toBeNull();
    });

    it('leaves the session of someone who signed in meanwhile, here or in another tab', () => {
      const sam = fakeToken({ id: 'u2', email: 'sam@example.com' });
      const here = change();
      auth.setSession(sam, 's1');
      here.req.flush(answer);
      expect(auth.getToken()).toBe(sam);

      auth.setSession(fakeToken(), 'r1');
      const there = change();
      localStorage.setItem('access_token', sam);
      localStorage.setItem('refresh_token', 's1');
      there.req.flush(answer);
      // Not a success to confirm in someone else's session
      expect(there.done).not.toHaveBeenCalled();
      expect(there.failed).toHaveBeenCalledOnceWith(jasmine.any(SessionChangedError));
      expect(tokenStore.readNow()).toEqual({ accessToken: sam, refreshToken: 's1' });
    });

    it('keeps the session when the API refuses', () => {
      const failed = jasmine.createSpy('failed');
      auth.changePassword('wrong', 'Another-2').subscribe({ error: failed });
      http.expectOne('/api/users/me/password').flush({}, { status: 403, statusText: 'Forbidden' });
      expect(failed).toHaveBeenCalledTimes(1);
      expect(tokenStore.readNow().refreshToken).toBe('r1');
    });
  });

  // The API ends the session when a token that was replaced a while ago is
  // sent, and tabs share one stored session
  describe('deleteAccount', () => {
    const remove = () => {
      const outcome: string[] = [];
      auth.deleteAccount('jane@example.com').subscribe({
        next: () => outcome.push('deleted'),
        error: () => outcome.push('failed'),
      });
      return { req: http.expectOne({ method: 'DELETE', url: '/api/users/me' }), outcome };
    };

    beforeEach(() => auth.setSession(fakeToken(), 'r1'));

    it('sends the address, then signs out here without a call and opens Login', () => {
      const clearFile = spyOn(TestBed.inject(ExportFileService), 'clear');
      const { req, outcome } = remove();
      expect(req.request.body).toEqual({ email: 'jane@example.com' });
      expect(auth.hasSession()).toBeTrue();
      req.flush(null, noContent);
      expect(outcome).toEqual(['deleted']);
      expect(auth.hasSession()).toBeFalse();
      expect(localStorage.getItem('refresh_token')).toBeNull();
      expect(clearFile).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledOnceWith(['/login'], { replaceUrl: true });
    });

    it('stays signed in when it fails', () => {
      const { req, outcome } = remove();
      req.flush({}, { status: 500, statusText: 'Error' });
      expect(outcome).toEqual(['failed']);
      expect(auth.hasSession()).toBeTrue();
      expect(navigate).not.toHaveBeenCalled();
    });

    it('leaves the session of someone who signed in meanwhile', () => {
      const { req } = remove();
      auth.setSession(fakeToken({ id: 'u2', email: 'sam@example.com' }), 'r2');
      req.flush(null, noContent);
      expect(auth.currentUser()?.id).toBe('u2');
      expect(navigate).not.toHaveBeenCalled();
    });
  });

  describe('with the session open in another tab', () => {
    const inSeconds = (seconds: number) => Math.floor(Date.now() / 1000) + seconds;
    /** What the other tab leaves in storage; this tab still holds r1 */
    const otherTabStores = (accessToken: string, refreshToken: string) => {
      localStorage.setItem('refresh_token', refreshToken);
      localStorage.setItem('access_token', accessToken);
    };

    beforeEach(() => auth.setSession(fakeToken({ exp: inSeconds(-60) }), 'r1'));

    it('takes over the pair the other tab stored instead of sending the old refresh token', () => {
      const stored = fakeToken({ exp: inSeconds(600) });
      otherTabStores(stored, 'r2');
      const tokens: string[] = [];
      auth.refresh().subscribe((t) => tokens.push(t));
      http.expectNone(`${api}/refresh`);
      expect(tokens).toEqual([stored]);
      expect(auth.getToken()).toBe(stored);
      expect(localStorage.getItem('refresh_token')).toBe('r2');
    });

    it('refreshes with the stored refresh token when the stored access token has run out too', () => {
      otherTabStores(fakeToken({ exp: inSeconds(-5) }), 'r2');
      auth.refresh().subscribe();
      const req = http.expectOne(`${api}/refresh`);
      expect(req.request.body).toEqual({ refresh_token: 'r2' });
      req.flush({ access_token: 'a3', refresh_token: 'r3' });
      expect(auth.getToken()).toBe('a3');
      expect(localStorage.getItem('refresh_token')).toBe('r3');
    });

    it('keeps the pair the other tab stored while the refresh token sent here was refused', () => {
      const failed = jasmine.createSpy('failed');
      auth.refresh().subscribe({ error: failed });
      const req = http.expectOne(`${api}/refresh`);
      // A password changed there ends r1 and starts a session of its own
      const stored = fakeToken({ exp: inSeconds(600) });
      otherTabStores(stored, 'r2');
      req.flush({}, unauthorized);
      expect(failed).toHaveBeenCalledOnceWith(jasmine.any(SessionChangedError));
      expect(auth.getToken()).toBe(stored);
      expect(localStorage.getItem('refresh_token')).toBe('r2');
      expect(navigate).not.toHaveBeenCalled();
    });

    describe('and an answer to a refresh that comes late', () => {
      const late = (stored: string) => {
        const tokens: string[] = [];
        auth.refresh().subscribe((t) => tokens.push(t));
        const req = http.expectOne(`${api}/refresh`);
        otherTabStores(stored, 'other');
        return { req, tokens };
      };

      it('keeps the pair of a password changed there, which has ended the one in the answer', () => {
        const stored = fakeToken({ exp: inSeconds(600), ver: 2 });
        const { req, tokens } = late(stored);
        req.flush({ access_token: fakeToken({ exp: inSeconds(600), ver: 1 }), refresh_token: 'r2' });
        expect(tokens).toEqual([stored]);
        expect(auth.getToken()).toBe(stored);
        expect(tokenStore.readNow()).toEqual({ accessToken: stored, refreshToken: 'other' });
      });

      it("doesn't take the token of someone else who signed in there, however often their password was changed", () => {
        const { req, tokens } = late(fakeToken({ id: 'u2', exp: inSeconds(600), ver: 9 }));
        const mine = fakeToken({ exp: inSeconds(600), ver: 1 });
        req.flush({ access_token: mine, refresh_token: 'r2' });
        expect(tokens).toEqual([mine]);
      });

      // Of two renewals at once the API keeps the one it gave last, usually the one that arrives last
      it('stores its own pair when the other tab has only renewed the session as well', () => {
        const { req, tokens } = late(fakeToken({ exp: inSeconds(600), ver: 1, jti: 'theirs' }));
        const mine = fakeToken({ exp: inSeconds(600), ver: 1, jti: 'mine' });
        req.flush({ access_token: mine, refresh_token: 'r2' });
        expect(tokens).toEqual([mine]);
        expect(tokenStore.readNow()).toEqual({ accessToken: mine, refreshToken: 'r2' });
      });
    });

    it("doesn't hand a request the token of someone else who signed in there", () => {
      otherTabStores(fakeToken({ id: 'u2', email: 'sam@example.com', exp: inSeconds(600) }), 'r2');
      let error: unknown;
      auth.refresh().subscribe({ error: (e) => (error = e) });
      expect(error).toBeInstanceOf(SessionChangedError);
      expect(auth.currentUser()?.email).toBe('sam@example.com');
      expect(localStorage.getItem('refresh_token')).toBe('r2');
    });

    describe('and the other tab changing storage', () => {
      // The browser tells every other tab of the origin, never the one that wrote
      const announce = (key: string | null) => window.dispatchEvent(new StorageEvent('storage', { key }));
      let alertCreate: jasmine.Spy;

      beforeEach(() => (alertCreate = spyOn(TestBed.inject(AlertController), 'create')));

      for (const [how, key] of [
        ['signed out', 'refresh_token'],
        ['cleared all storage', null],
      ] as const) {
        it(`signs out here too when it ${how}: no alert, no call, then Login`, () => {
          clearStoredSession();
          announce(key);
          expect(auth.hasSession()).toBeFalse();
          expect(auth.getToken()).toBeNull();
          expect(navigate).toHaveBeenCalledOnceWith(['/login'], { replaceUrl: true });
          expect(alertCreate).not.toHaveBeenCalled();
        });
      }

      it('stays signed in when it renewed the session, or signed in again right after signing out', () => {
        otherTabStores(fakeToken(), 'r2');
        announce('refresh_token');
        announce('access_token');
        expect(auth.hasSession()).toBeTrue();
        expect(localStorage.getItem('refresh_token')).toBe('r2');
        expect(navigate).not.toHaveBeenCalled();
      });

      it('does nothing when already signed out', () => {
        auth.logout();
        http.expectOne(`${api}/logout`).flush(null, noContent);
        navigate.calls.reset();
        announce('refresh_token');
        expect(navigate).not.toHaveBeenCalled();
      });
    });

    it('ends the session the other tab renewed when signing out here', () => {
      otherTabStores(fakeToken({ exp: inSeconds(600) }), 'r2');
      auth.logout();
      const req = http.expectOne(`${api}/logout`);
      expect(req.request.body).toEqual({ refresh_token: 'r2' });
      req.flush(null, noContent);
    });
  });

  describe('currentUser', () => {
    it("takes the id from the token's subject, as the API signs it", () => {
      auth.setSession(fakeToken({ id: 'u9', email: 'nine@example.com' }), 'r1');
      expect(auth.currentUser()).toEqual(jasmine.objectContaining({ id: 'u9', email: 'nine@example.com' }));
    });

    it('is null for a token it cannot read', () => {
      auth.setSession('not-a-jwt', 'r1');
      expect(auth.hasSession()).toBeTrue();
      expect(auth.currentUser()).toBeNull();
    });
  });
});
