import { fakeAsync, flushMicrotasks, TestBed } from '@angular/core/testing';
import { HttpClient, HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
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
