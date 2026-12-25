import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from './auth.service';
import { clearStoredSession, fakeToken } from './auth.testing';
import { BodyDataService } from './body-data.service';
import { BODY_DATA, BODY_DATA_URL, NO_BODY_DATA, expectBodyData } from './body-data.testing';

describe('BodyDataService', () => {
  let http: HttpTestingController;
  let auth: AuthService;
  let service: BodyDataService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
    auth.setSession(fakeToken(), 'r1');
    service = TestBed.inject(BodyDataService);
  });

  afterEach(() => {
    http.verify();
    clearStoredSession();
  });

  const load = () => {
    const answered = jasmine.createSpy('answered');
    service.load().subscribe(answered);
    return { req: expectBodyData(http), answered };
  };

  it('is unknown, and not missing, until the API answers', () => {
    const { req, answered } = load();
    expect(service.bodyData()).toBeUndefined();
    expect(service.missing()).toBeFalse();
    req.flush(BODY_DATA);
    expect(service.bodyData()).toEqual(BODY_DATA);
    expect(service.missing()).toBeFalse();
    expect(answered).toHaveBeenCalledTimes(1);
  });

  it('is missing when the API has none', () => {
    const { req, answered } = load();
    req.flush({ message: 'There is no body data yet' }, NO_BODY_DATA);
    expect(service.bodyData()).toBeNull();
    expect(service.missing()).toBeTrue();
    expect(service.error()).toBe('');
    expect(answered).toHaveBeenCalledTimes(1);
  });

  for (const status of [0, 401, 500, 503]) {
    it(`stays unknown, and says why, when the request fails with ${status}`, () => {
      const { req, answered } = load();
      if (status) req.flush({}, { status, statusText: 'Error' });
      else req.error(new ProgressEvent('offline'));
      expect(service.bodyData()).toBeUndefined();
      expect(service.missing()).toBeFalse();
      expect(service.error()).not.toBe('');
      expect(answered).toHaveBeenCalledTimes(1);

      const again = load();
      expect(service.error()).toBe('');
      again.req.flush(BODY_DATA);
      expect(service.bodyData()).toEqual(BODY_DATA);
    });
  }

  it('saves all of it, and has it once the API has', () => {
    load().req.flush({}, NO_BODY_DATA);
    service.save(BODY_DATA).subscribe();
    const req = expectBodyData(http, 'PUT');
    expect(req.request.body).toEqual(BODY_DATA);
    expect(service.missing()).toBeTrue();
    req.flush(BODY_DATA);
    expect(service.bodyData()).toEqual(BODY_DATA);
    expect(service.missing()).toBeFalse();
  });

  it('hands on why saving failed, and keeps what it had', () => {
    load().req.flush(BODY_DATA);
    const failed = jasmine.createSpy('failed');
    service.save({ ...BODY_DATA, heightCm: 170 }).subscribe({ error: failed });
    expectBodyData(http, 'PUT').error(new ProgressEvent('offline'));
    expect(failed).toHaveBeenCalledTimes(1);
    expect(service.bodyData()).toEqual(BODY_DATA);
  });

  it('is not made missing again by an answer from before the save, or by a failure', () => {
    for (let i = 0; i < 3; i++) service.load().subscribe();
    const [first, late, lost] = http.match({ method: 'GET', url: BODY_DATA_URL });
    first.flush({}, NO_BODY_DATA);
    lost.error(new ProgressEvent('offline'));
    expect(service.missing()).toBeTrue();
    service.save(BODY_DATA).subscribe();
    expectBodyData(http, 'PUT').flush(BODY_DATA);
    late.flush({}, NO_BODY_DATA);
    expect(service.bodyData()).toEqual(BODY_DATA);
  });

  it("is never another user's", () => {
    const { req } = load();
    const saved = jasmine.createSpy('saved');
    service.save(BODY_DATA).subscribe(saved);
    const save = expectBodyData(http, 'PUT');
    auth.setSession(fakeToken({ id: 'u2', email: 'sam@example.com' }), 'r2');
    req.flush({}, NO_BODY_DATA);
    save.flush(BODY_DATA);
    expect(service.bodyData()).toBeUndefined();
    expect(service.missing()).toBeFalse();
    expect(saved).not.toHaveBeenCalled();
  });
});
