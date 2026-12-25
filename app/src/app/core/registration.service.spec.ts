import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { RegistrationService } from './registration.service';

describe('RegistrationService', () => {
  let registration: RegistrationService;
  let http: HttpTestingController;
  // Spelled out: the app and the API share one address, the API under /api
  const url = '/api/auth/registration';

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    registration = TestBed.inject(RegistrationService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  for (const open of [true, false]) {
    it(`says that registration is ${open ? 'open' : 'closed'}`, () => {
      const answers: boolean[] = [];
      registration.isOpen().subscribe((answer) => answers.push(answer));
      http.expectOne({ method: 'GET', url }).flush({ open });
      expect(answers).toEqual([open]);
    });
  }

  it('takes registration as open unless the API says otherwise', () => {
    const answers: boolean[] = [];
    registration.isOpen().subscribe((answer) => answers.push(answer));
    http.expectOne(url).flush({});
    expect(answers).toEqual([true]);
  });

  it('gives up after 10 seconds without an answer', () => {
    jasmine.clock().install();
    try {
      let failed = false;
      registration.isOpen().subscribe({ error: () => (failed = true) });
      const question = http.expectOne(url);
      jasmine.clock().tick(9_999);
      expect(failed).toBeFalse();
      jasmine.clock().tick(1);
      expect(failed).toBeTrue();
      expect(question.cancelled).toBeTrue();
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('passes an error on', () => {
    let failure: unknown;
    registration.isOpen().subscribe({ error: (error: unknown) => (failure = error) });
    http.expectOne(url).flush(null, { status: 503, statusText: 'Service Unavailable' });
    expect((failure as HttpErrorResponse).status).toBe(503);
  });
});
