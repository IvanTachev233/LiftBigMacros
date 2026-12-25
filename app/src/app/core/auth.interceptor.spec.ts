import { fakeAsync, flushMicrotasks, TestBed, tick } from '@angular/core/testing';
import { HttpClient, HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { AlertController } from '@ionic/angular';
import { authInterceptor } from './auth.interceptor';
import { AuthService } from './auth.service';
import { clearStoredSession, fakeToken } from './auth.testing';

describe('authInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let auth: AuthService;
  let navigate: jasmine.Spy;
  let alertCreate: jasmine.Spy;
  let errors: HttpErrorResponse[];

  const url = '/api/weigh-ins';
  const refreshUrl = '/api/auth/refresh';
  const fresh = fakeToken({ jti: 'fresh' });
  const unauthorized = { status: 401, statusText: 'Unauthorized' };
  const noContent = { status: 204, statusText: 'No Content' };
  const expiringIn = (seconds: number) => fakeToken({ exp: Math.floor(Date.now() / 1000) + seconds });

  const get = (to = url) => http.get(to).subscribe({ error: (e: HttpErrorResponse) => errors.push(e) });
  // Answers 401 to every pending request still sent with the old token
  const deny = (to = url) =>
    httpMock
      .match((r) => r.url === to && r.headers.get('Authorization') !== `Bearer ${fresh}`)
      .forEach((r) => r.flush({}, unauthorized));
  const expectRefresh = () => {
    const req = httpMock.expectOne(refreshUrl);
    expect(req.request.body).toEqual({ refresh_token: 'r1' });
    return req;
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    });
    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    alertCreate = spyOn(TestBed.inject(AlertController), 'create').and.resolveTo({
      present: () => Promise.resolve(),
      onDidDismiss: () => Promise.resolve({}),
    } as unknown as HTMLIonAlertElement);
    errors = [];
    auth.setSession(fakeToken(), 'r1');
  });

  afterEach(() => {
    httpMock.verify();
    clearStoredSession();
  });

  it('sends the token to the API', () => {
    get();
    const req = httpMock.expectOne(url);
    expect(req.request.headers.get('Authorization')).toBe(`Bearer ${fakeToken()}`);
    req.flush([]);
  });

  it('keeps the token from another host, and ignores its 401', () => {
    get('https://example.com/data');
    const req = httpMock.expectOne('https://example.com/data');
    expect(req.request.headers.has('Authorization')).toBeFalse();
    req.flush({}, unauthorized);
    httpMock.expectNone(refreshUrl);
    expect(auth.hasSession()).toBeTrue();
  });

  it('shares one refresh between parallel 401s and retries each once with the new token', () => {
    get();
    get();
    get();
    deny();
    expectRefresh().flush({ access_token: fresh, refresh_token: 'r2' });
    const retries = httpMock.match(url);
    expect(retries.length).toBe(3);
    retries.forEach((r) => {
      expect(r.request.headers.get('Authorization')).toBe(`Bearer ${fresh}`);
      r.flush([]);
    });
    expect(errors).toEqual([]);
    expect(auth.getToken()).toBe(fresh);
    expect(localStorage.getItem('refresh_token')).toBe('r2');
  });

  it('retries with the new token, without refreshing again, when a 401 arrives after a refresh', () => {
    get();
    get();
    const [first, second] = httpMock.match(url);
    first.flush({}, unauthorized);
    expectRefresh().flush({ access_token: fresh, refresh_token: 'r2' });
    httpMock.expectOne(url).flush([]);
    second.flush({}, unauthorized);
    httpMock.expectNone(refreshUrl);
    const retry = httpMock.expectOne(url);
    expect(retry.request.headers.get('Authorization')).toBe(`Bearer ${fresh}`);
    retry.flush([]);
    expect(errors).toEqual([]);
  });

  it("doesn't repeat a request with the token of someone who has signed in since", () => {
    http.put(url, { weightKg: 73 }).subscribe({ error: (e: HttpErrorResponse) => errors.push(e) });
    const req = httpMock.expectOne(url);
    auth.setSession(fakeToken({ id: 'u2' }), 'r2');
    req.flush({}, unauthorized);
    httpMock.expectNone(url);
    httpMock.expectNone(refreshUrl);
    expect(errors.map((e) => e.status)).toEqual([401]);
    expect(auth.hasSession()).toBeTrue();
  });

  describe('while the password is being changed', () => {
    const passwordUrl = '/api/users/me/password';
    const changed = {
      access_token: fakeToken({ jti: 'changed', ver: 1 }),
      refresh_token: 'n1',
      user: { id: 'u1', email: 'jane@example.com' },
    };
    let done: jasmine.Spy;
    let failed: jasmine.Spy;

    const change = () => {
      done = jasmine.createSpy('done');
      failed = jasmine.createSpy('failed');
      auth.changePassword('Secret-1', 'Another-2').subscribe({ next: done, error: failed });
    };
    const bearer = (req: TestRequest) => req.request.headers.get('Authorization');

    // The API ends the old tokens when it has the new password, and its answer is still on the way
    it('a request that is refused waits for it, and is sent again with the new token', () => {
      change();
      get();
      deny();
      httpMock.expectNone(refreshUrl);
      httpMock.expectNone(url);
      httpMock.expectOne(passwordUrl).flush(changed);
      expect(done).toHaveBeenCalledTimes(1);
      const retry = httpMock.expectOne(url);
      expect(bearer(retry)).toBe(`Bearer ${changed.access_token}`);
      retry.flush([]);
      expect(errors).toEqual([]);
      expect(auth.hasSession()).toBeTrue();
      expect(localStorage.getItem('refresh_token')).toBe('n1');
      expect(alertCreate).not.toHaveBeenCalled();
    });

    it('a request whose token runs out waits for it too', () => {
      auth.setSession(expiringIn(60), 'r1');
      change();
      auth.setSession(expiringIn(20), 'r1');
      get();
      httpMock.expectNone(refreshUrl);
      httpMock.expectNone(url);
      httpMock.expectOne(passwordUrl).flush(changed);
      expect(bearer(httpMock.expectOne(url))).toBe(`Bearer ${changed.access_token}`);
    });

    it('and that failed, the requests that waited renew the session once, as before', () => {
      change();
      get();
      get();
      deny();
      httpMock.expectOne(passwordUrl).flush({}, { status: 403, statusText: 'Forbidden' });
      expect(failed).toHaveBeenCalledTimes(1);
      expectRefresh().flush({ access_token: fresh, refresh_token: 'r2' });
      expect(httpMock.match(url).map(bearer)).toEqual([`Bearer ${fresh}`, `Bearer ${fresh}`]);
      expect(errors).toEqual([]);
    });

    it('the change renews the session for itself, which would otherwise wait for its own end', () => {
      auth.setSession(expiringIn(20), 'r1');
      change();
      get();
      httpMock.expectNone(passwordUrl);
      expectRefresh().flush({ access_token: fresh, refresh_token: 'r2' });
      const req = httpMock.expectOne(passwordUrl);
      expect(bearer(req)).toBe(`Bearer ${fresh}`);
      req.flush(changed);
      expect(done).toHaveBeenCalledTimes(1);
      expect(bearer(httpMock.expectOne(url))).toBe(`Bearer ${changed.access_token}`);
    });

    it('the change renews the session for itself after a 401, and is sent again', () => {
      change();
      httpMock.expectOne(passwordUrl).flush({}, unauthorized);
      expectRefresh().flush({ access_token: fresh, refresh_token: 'r2' });
      httpMock.expectOne(passwordUrl).flush(changed);
      expect(done).toHaveBeenCalledTimes(1);
      expect(localStorage.getItem('refresh_token')).toBe('n1');
    });

    // The API may end that token too before the request arrives
    it('a request refused after that renewal waits as well, instead of going out with its token', () => {
      change();
      get();
      httpMock.expectOne(passwordUrl).flush({}, unauthorized);
      expectRefresh().flush({ access_token: fresh, refresh_token: 'r2' });
      deny();
      httpMock.expectNone(url);
      httpMock.expectOne(passwordUrl).flush(changed);
      expect(bearer(httpMock.expectOne(url))).toBe(`Bearer ${changed.access_token}`);
    });

    it('ends without an answer in 15 seconds like a lost connection, and what waited goes on', fakeAsync(() => {
      change();
      get();
      deny();
      tick(14_999);
      expect(failed).not.toHaveBeenCalled();
      tick(1);
      expect(failed.calls.mostRecent().args[0].status).toBe(0);
      expect(httpMock.expectOne(passwordUrl).cancelled).toBeTrue();
      expectRefresh().flush({ access_token: fresh, refresh_token: 'r2' });
      httpMock.expectOne(url).flush([]);
      expect(errors).toEqual([]);
    }));

    it('a request that waited is not sent once the user has signed out', () => {
      change();
      get();
      deny();
      auth.logout();
      httpMock.expectOne('/api/auth/logout').flush(null, noContent);
      httpMock.expectOne(passwordUrl).flush(changed);
      httpMock.expectNone(url);
      httpMock.expectNone(refreshUrl);
      expect(errors.map((e) => e.status)).toEqual([401]);
      expect(auth.hasSession()).toBeFalse();
    });

    it('a request that waited is not sent for someone who has signed in since', () => {
      change();
      get();
      deny();
      auth.setSession(fakeToken({ id: 'u2' }), 's1');
      httpMock.expectOne(passwordUrl).flush(changed);
      httpMock.expectNone(url);
      httpMock.expectNone(refreshUrl);
      expect(errors.map((e) => e.status)).toEqual([401]);
      expect(localStorage.getItem('refresh_token')).toBe('s1');
    });

    it('requests after it no longer wait', () => {
      change();
      httpMock.expectOne(passwordUrl).flush(changed);
      get();
      httpMock.expectOne(url).flush({}, unauthorized);
      const req = httpMock.expectOne(refreshUrl);
      expect(req.request.body).toEqual({ refresh_token: 'n1' });
      req.flush({ access_token: fresh, refresh_token: 'n2' });
      httpMock.expectOne(url).flush([]);
    });
  });

  it('passes a second 401 from the retry through, with no second refresh', () => {
    get();
    deny();
    expectRefresh().flush({ access_token: fresh, refresh_token: 'r2' });
    httpMock.expectOne(url).flush({}, unauthorized);
    httpMock.expectNone(refreshUrl);
    expect(errors.map((e) => e.status)).toEqual([401]);
    expect(auth.hasSession()).toBeTrue();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('stays signed in and passes the error through when the refresh hits a network error', () => {
    get();
    deny();
    expectRefresh().error(new ProgressEvent('offline'));
    expect(errors.map((e) => e.status)).toEqual([0]);
    expect(auth.hasSession()).toBeTrue();
    expect(localStorage.getItem('refresh_token')).toBe('r1');
    expect(navigate).not.toHaveBeenCalled();
    expect(alertCreate).not.toHaveBeenCalled();
  });

  it('stays signed in and passes the error through when the refresh answers 5xx', () => {
    get();
    deny();
    expectRefresh().flush({}, { status: 503, statusText: 'Unavailable' });
    expect(errors.map((e) => e.status)).toEqual([503]);
    expect(auth.hasSession()).toBeTrue();
    expect(localStorage.getItem('refresh_token')).toBe('r1');
    expect(navigate).not.toHaveBeenCalled();
    expect(alertCreate).not.toHaveBeenCalled();
  });

  it('stays signed in on a 403, 429 or 5xx from a request, without refreshing', () => {
    get();
    httpMock.expectOne(url).flush({}, { status: 403, statusText: 'Forbidden' });
    get();
    httpMock.expectOne(url).flush({}, { status: 429, statusText: 'Too Many Requests' });
    get();
    httpMock.expectOne(url).flush({}, { status: 500, statusText: 'Error' });
    httpMock.expectNone(refreshUrl);
    expect(errors.map((e) => e.status)).toEqual([403, 429, 500]);
    expect(auth.hasSession()).toBeTrue();
  });

  it('ends the session on a 401 from refresh: alert, then Login', fakeAsync(() => {
    get();
    deny();
    expectRefresh().flush({}, unauthorized);
    flushMicrotasks();
    expect(errors.map((e) => e.status)).toEqual([401]);
    expect(auth.hasSession()).toBeFalse();
    expect(localStorage.getItem('refresh_token')).toBeNull();
    expect(alertCreate).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ header: 'Your session ended', buttons: ['Log in again'], backdropDismiss: false }),
    );
    expect(navigate).toHaveBeenCalledWith(['/login'], { replaceUrl: true });
    // The API has already ended the session, so there's nothing to sign out of
    httpMock.expectNone('/api/auth/logout');
  }));

  it('leaves 401s from the login and account endpoints alone, with or without a query string', () => {
    const paths = [
      'login',
      'login?source=app',
      'register',
      'verify-email',
      'resend-verification',
      'forgot-password',
      'reset-password',
      'logout',
    ];
    for (const path of paths) {
      get(`/api/auth/${path}`);
      httpMock.expectOne(`/api/auth/${path}`).flush({}, unauthorized);
    }
    httpMock.expectNone(refreshUrl);
    expect(errors.length).toBe(paths.length);
    expect(auth.hasSession()).toBeTrue();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('still refreshes for an API URL that only starts like one of those', () => {
    get('/api/auth/logout-all');
    deny('/api/auth/logout-all');
    expectRefresh().flush({ access_token: fresh, refresh_token: 'r2' });
    httpMock.expectOne('/api/auth/logout-all').flush(null);
    expect(errors).toEqual([]);
  });

  it("doesn't send a request waiting on a refresh once the user has signed out", () => {
    get();
    deny();
    const refresh = expectRefresh();
    auth.logout();
    httpMock.expectOne('/api/auth/logout').flush(null, noContent);
    refresh.flush({ access_token: fresh, refresh_token: 'r2' });
    httpMock.expectNone(url);
    expect(errors.map((e) => e.status)).toEqual([401]);
    expect(auth.hasSession()).toBeFalse();
  });

  it("doesn't send a request waiting on an early refresh once the user has signed out", () => {
    auth.setSession(expiringIn(20), 'r1');
    get();
    const refresh = expectRefresh();
    auth.logout();
    httpMock.expectOne('/api/auth/logout').flush(null, noContent);
    refresh.flush({ access_token: fresh, refresh_token: 'r2' });
    httpMock.expectNone(url);
    expect(errors.length).toBe(1);
  });

  it('shares one early refresh between requests sent within 30 seconds of the expiry', () => {
    auth.setSession(expiringIn(20), 'r1');
    get();
    get();
    get();
    httpMock.expectNone(url);
    expectRefresh().flush({ access_token: fresh, refresh_token: 'r2' });
    const sent = httpMock.match(url);
    expect(sent.length).toBe(3);
    sent.forEach((r) => {
      expect(r.request.headers.get('Authorization')).toBe(`Bearer ${fresh}`);
      r.flush([]);
    });
    expect(errors).toEqual([]);
  });

  it('refreshes before sending when there is no access token, only a refresh token', () => {
    auth.setSession('', 'r1');
    get();
    expectRefresh().flush({ access_token: fresh, refresh_token: 'r2' });
    const req = httpMock.expectOne(url);
    expect(req.request.headers.get('Authorization')).toBe(`Bearer ${fresh}`);
    req.flush([]);
  });

  it('sends without refreshing while the access token has more than 30 seconds left', () => {
    auth.setSession(expiringIn(60), 'r1');
    get();
    httpMock.expectNone(refreshUrl);
    const req = httpMock.expectOne(url);
    expect(req.request.headers.has('Authorization')).toBeTrue();
    req.flush([]);
  });

  it('sends with the current token when an early refresh fails on the network', () => {
    const expiring = expiringIn(20);
    auth.setSession(expiring, 'r1');
    get();
    expectRefresh().error(new ProgressEvent('offline'));
    const req = httpMock.expectOne(url);
    expect(req.request.headers.get('Authorization')).toBe(`Bearer ${expiring}`);
    req.flush({}, unauthorized);
    httpMock.expectNone(refreshUrl);
    expect(errors.map((e) => e.status)).toEqual([401]);
    expect(auth.hasSession()).toBeTrue();
  });
});
