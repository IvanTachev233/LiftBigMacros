import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { HttpTestingController } from '@angular/common/http/testing';
import { TODAY, expectEstimates, expectLoad, fakeEstimates, trendsProviders, weighIn } from '../pages/trends/trends.testing';
import { AuthService } from './auth.service';
import { clearStoredSession, fakeToken } from './auth.testing';
import { ExpenditureService } from './expenditure.service';
import { loadError } from './save-error';
import { WeighInsService } from './weigh-ins.service';

describe('ExpenditureService', () => {
  let service: ExpenditureService;
  let weighIns: WeighInsService;
  let http: HttpTestingController;
  const first = weighIn(TODAY, 73);
  const [before, after] = [fakeEstimates(['ON_PAUSE']), fakeEstimates(['ON_PAUSE', 'UPDATING'])];
  const days = () => service.expenditure()?.days;

  const load = () => {
    weighIns.refresh();
    expectLoad(http).answer([first]);
    expectEstimates(http).answer(before);
  };

  beforeEach(() => {
    jasmine.clock().install();
    // In a time zone behind UTC it is already tomorrow there
    jasmine.clock().mockDate(new Date(2026, 11, 25, 23, 50));
    TestBed.configureTestingModule({ providers: trendsProviders });
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    http = TestBed.inject(HttpTestingController);
    weighIns = TestBed.inject(WeighInsService);
    service = TestBed.inject(ExpenditureService);
    TestBed.tick();
  });

  afterEach(() => {
    clearStoredSession();
    jasmine.clock().uninstall();
    http.verify();
  });

  it("is loaded with the weigh-ins, up to the device's today", () => {
    expect(service.expenditure()).toBeNull();
    load();
    expect(service.expenditure()).toEqual({ algorithmVersion: 'filter-2', missing: null, days: before });
  });

  it('is loaded again after a weigh-in is saved, once the API has it', () => {
    load();
    weighIns.save(first).subscribe();
    const put = http.expectOne({ method: 'PUT', url: `/api/weigh-ins/${TODAY}` });
    http.expectNone((req) => req.url.endsWith('/expenditure'));
    put.flush(first);
    expect(days()).toEqual(before);
    expectLoad(http).answer([first]);
    expectEstimates(http).answer(after);
    expect(days()).toEqual(after);
  });

  it('is loaded again after a weigh-in is deleted', () => {
    load();
    weighIns.hide(first);
    weighIns.delete(first).subscribe();
    http.expectOne({ method: 'DELETE', url: `/api/weigh-ins/${TODAY}` }).flush(null, { status: 204, statusText: 'No Content' });
    expectLoad(http).answer([]);
    expectEstimates(http).answer([], 'WEIGH_IN');
    expect(service.expenditure()).toEqual({ algorithmVersion: 'filter-2', missing: 'WEIGH_IN', days: [] });
  });

  it('takes the answer to the latest request only', () => {
    weighIns.refresh();
    expectLoad(http).answer([first]);
    const early = expectEstimates(http);
    weighIns.refresh();
    expect(early.req.cancelled).toBeTrue();
    expectLoad(http).answer([first]);
    expectEstimates(http).answer(after);
    expect(days()).toEqual(after);
  });

  it('says why it failed, keeps what was there, and forgets the reason with the next try', () => {
    load();
    weighIns.refresh();
    expectLoad(http).answer([first]);
    expectEstimates(http).req.error(new ProgressEvent('offline'));
    expect(service.error()).toBe(loadError({ status: 0 } as HttpErrorResponse));
    expect(weighIns.error()).toBe('');
    expect(days()).toEqual(before);
    load();
    expect(service.error()).toBe('');
  });

  it('is loaded anew for someone else who signs in, who never sees that of the one before', () => {
    load();
    TestBed.inject(AuthService).setSession(fakeToken({ id: 'u2' }), 'r2');
    expect(service.expenditure()).toBeNull();
    TestBed.tick();
    expectLoad(http).answer([first]);
    expectEstimates(http).answer(after);
    expect(days()).toEqual(after);
  });
});
