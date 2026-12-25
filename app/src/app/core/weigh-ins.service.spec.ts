import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { HttpTestingController } from '@angular/common/http/testing';
import { TODAY, expectLoad, trendsProviders, weighIn } from '../pages/trends/trends.testing';
import { AuthService } from './auth.service';
import { clearStoredSession, fakeToken } from './auth.testing';
import { ConnectionService } from './connection.service';
import { loadError } from './save-error';
import { WeighIn, WeighInsService } from './weigh-ins.service';

describe('WeighInsService', () => {
  let service: WeighInsService;
  let http: HttpTestingController;
  const [first, second] = [weighIn('2026-12-20', 73.4), weighIn('2026-12-24', 73)];
  const offline = () => new ProgressEvent('offline');
  const noContent = { status: 204, statusText: 'No Content' };
  const at = (date: string) => `/api/weigh-ins/${date}`;
  const trend = () => service.trend()?.map(({ date }) => date);

  const load = (...weighIns: WeighIn[]) => {
    service.refresh();
    expectLoad(http).answer(weighIns);
  };

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 11, 25, 23, 50));
    TestBed.configureTestingModule({ providers: trendsProviders });
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(WeighInsService);
    TestBed.tick();
  });

  afterEach(() => {
    clearStoredSession();
    jasmine.clock().uninstall();
    http.verify();
  });

  describe('loading', () => {
    // In a time zone behind UTC it is already tomorrow there
    it("asks for every weigh-in, and for the trend up to the device's today without a start", () => {
      expect(service.weighIns()).toBeNull();
      expect(service.trend()).toBeNull();
      load(first, second);
      expect(service.weighIns()).toEqual([first, second]);
      expect(trend()?.[0]).toBe('2026-12-20');
      expect(trend()?.slice(-1)[0]).toBe(TODAY);
    });

    it('says why it failed, keeps what was there, and forgets the reason with the next try', () => {
      load(first);
      service.refresh();
      const { series } = expectLoad(http);
      series.error(offline());
      expect(service.error()).toBe(loadError({ status: 0 } as HttpErrorResponse));
      expect(service.weighIns()).toEqual([first]);
      load(first, second);
      expect(service.error()).toBe('');
      expect(service.weighIns()).toEqual([first, second]);
    });

    it('takes the answer to the latest request only', () => {
      service.refresh();
      const early = expectLoad(http);
      service.refresh();
      expect(early.list.cancelled).toBeTrue();
      expectLoad(http).answer([second]);
      expect(service.weighIns()).toEqual([second]);
    });
  });

  describe('loading again by itself', () => {
    const comeBack = () => document.dispatchEvent(new Event('visibilitychange'));

    it('when the app comes back to the front, up to the new today', () => {
      load(first);
      jasmine.clock().mockDate(new Date(2026, 11, 26, 7, 0));
      comeBack();
      expectLoad(http, '2026-12-26').answer([first]);
      expect(trend()?.slice(-1)[0]).toBe('2026-12-26');
    });

    it('when the connection is back', () => {
      const connection = TestBed.inject(ConnectionService);
      load(first);
      connection.offline.set(true);
      TestBed.tick();
      connection.offline.set(false);
      TestBed.tick();
      expectLoad(http).answer([first, second]);
      expect(service.weighIns()).toEqual([first, second]);
    });

    it('for another user who signs in, who never sees those of the one before', () => {
      load(first);
      TestBed.inject(AuthService).setSession(fakeToken({ id: 'u2' }), 'r2');
      expect(service.weighIns()).toBeNull();
      expect(service.trend()).toBeNull();
      TestBed.tick();
      expectLoad(http).answer([second]);
      expect(service.weighIns()).toEqual([second]);
    });

    it('not before anything asked for them', () => {
      comeBack();
      TestBed.inject(AuthService).setSession(fakeToken({ id: 'u2' }), 'r2');
      TestBed.tick();
      http.expectNone(() => true);
    });

    it('not once the user signed out, nor after that until they are asked for again', () => {
      load(first);
      const auth = TestBed.inject(AuthService);
      auth.logout();
      http.expectOne('/api/auth/logout').flush(null, noContent);
      TestBed.tick();
      comeBack();
      auth.setSession(fakeToken(), 'r3');
      TestBed.tick();
      http.expectNone(() => true);
      expect(service.weighIns()).toBeNull();
    });
  });

  describe('saving', () => {
    it("has the day's weigh-in at once, in date order, and then loads the new trend", () => {
      load(first, second);
      const saved = weighIn('2026-12-22', 73.2);
      let answer: WeighIn | undefined;
      service.save(saved).subscribe((a) => (answer = a));
      const req = http.expectOne({ method: 'PUT', url: at('2026-12-22') });
      expect(req.request.body).toEqual({ weightKg: 73.2 });
      req.flush(saved);
      expect(answer).toEqual(saved);
      expect(service.weighIns()).toEqual([first, saved, second]);
      expectLoad(http).answer([first, saved, second]);
    });

    it('puts a second one for a day in place of the first', () => {
      load(first, second);
      const saved = weighIn(second.date, 72.5);
      service.save(saved).subscribe();
      http.expectOne(at(second.date)).flush(saved);
      expect(service.weighIns()).toEqual([first, saved]);
      expectLoad(http).answer([first, saved]);
    });

    it('drops an answer from before the save', () => {
      load(first);
      service.refresh();
      const early = expectLoad(http);
      service.save(second).subscribe();
      http.expectOne(at(second.date)).flush(second);
      expect(early.series.cancelled).toBeTrue();
      expectLoad(http).answer([first, second]);
    });

    it('hands on why it failed, and changes nothing', () => {
      load(first);
      let status: number | undefined;
      service.save(second).subscribe({ error: (err: HttpErrorResponse) => (status = err.status) });
      http.expectOne(at(second.date)).error(offline());
      expect(status).toBe(0);
      expect(service.weighIns()).toEqual([first]);
    });

    it('ends without an answer when someone else has signed in', () => {
      load(first);
      const answered = jasmine.createSpy('answered');
      service.save(second).subscribe({ next: answered, error: answered });
      const req = http.expectOne(at(second.date));
      TestBed.inject(AuthService).setSession(fakeToken({ id: 'u2' }), 'r2');
      req.flush(second);
      expect(answered).not.toHaveBeenCalled();
      expect(service.weighIns()).toBeNull();
      TestBed.tick();
      expectLoad(http).answer([]);
    });
  });

  describe('deleting', () => {
    it('hides it at once, also from an answer that still has it, and puts it back', () => {
      load(first, second);
      service.hide(second);
      expect(service.weighIns()).toEqual([first]);
      load(first, second);
      expect(service.weighIns()).toEqual([first]);
      service.restore(second);
      expect(service.weighIns()).toEqual([first, second]);
    });

    it('sends the delete, and then loads the new trend', () => {
      load(first, second);
      service.hide(second);
      service.delete(second).subscribe();
      http.expectOne({ method: 'DELETE', url: at(second.date) }).flush(null, noContent);
      expect(service.weighIns()).toEqual([first]);
      expectLoad(http).answer([first]);
      // The day is free again
      service.save(second).subscribe();
      http.expectOne(at(second.date)).flush(second);
      expect(service.weighIns()).toEqual([first, second]);
      expectLoad(http).answer([first, second]);
    });

    it('counts one that is already gone as deleted', () => {
      load(first);
      const deleted = jasmine.createSpy('deleted');
      service.hide(first);
      service.delete(first).subscribe(deleted);
      http.expectOne(at(first.date)).flush({}, { status: 404, statusText: 'Not Found' });
      expect(deleted).toHaveBeenCalledTimes(1);
      expect(service.weighIns()).toEqual([]);
      expectLoad(http).answer([]);
    });

    it('is still sent when the weigh-in that would have taken its place could not be saved', () => {
      load(first);
      service.hide(first);
      service.save(weighIn(first.date, 72)).subscribe({ error: () => undefined });
      // The notice of the delete ends while the save is on its way
      service.delete(first).subscribe();
      http.expectOne({ method: 'PUT', url: at(first.date) }).error(offline());
      http.expectOne({ method: 'DELETE', url: at(first.date) }).flush(null, noContent);
      expect(service.weighIns()).toEqual([]);
      expectLoad(http).answer([]);
    });

    it('goes before a weigh-in saved for that day while it is on its way', () => {
      load(first);
      service.hide(first);
      service.delete(first).subscribe();
      const again = weighIn(first.date, 72);
      service.save(again).subscribe();
      http.expectNone({ method: 'PUT' });
      http.expectOne({ method: 'DELETE', url: at(first.date) }).flush(null, noContent);
      http.expectOne({ method: 'PUT', url: at(first.date) }).flush(again);
      expect(service.weighIns()).toEqual([again]);
      // The first load was cancelled by the second
      http.match('/api/weigh-ins').filter((r) => !r.cancelled).forEach((r) => r.flush([again]));
      http.match(() => true).filter((r) => !r.cancelled).forEach((r) => r.flush([]));
    });

    it('does not send what still waits its turn to the account of someone else', () => {
      load(first);
      service.hide(first);
      service.delete(first).subscribe();
      service.save(weighIn(first.date, 72)).subscribe();
      const sent = http.expectOne({ method: 'DELETE', url: at(first.date) });
      TestBed.inject(AuthService).setSession(fakeToken({ id: 'u2' }), 'r2');
      sent.flush(null, noContent);
      http.expectNone({ method: 'PUT' });
      TestBed.tick();
      expectLoad(http).answer([]);
    });

    it('spares a weigh-in saved for that day since', () => {
      load(first);
      service.hide(first);
      const again = weighIn(first.date, 72);
      service.save(again).subscribe();
      http.expectOne(at(first.date)).flush(again);
      expectLoad(http).answer([again]);
      const done = jasmine.createSpy('done');
      service.delete(first).subscribe({ complete: done });
      http.expectNone({ method: 'DELETE' });
      expect(done).toHaveBeenCalledTimes(1);
      expect(service.weighIns()).toEqual([again]);
    });

    it('spares it also when that one is waiting to be deleted itself', () => {
      load(first);
      service.hide(first);
      const again = weighIn(first.date, 72);
      service.save(again).subscribe();
      http.expectOne(at(first.date)).flush(again);
      expectLoad(http).answer([again]);
      service.hide(again);
      service.delete(first).subscribe();
      http.expectNone({ method: 'DELETE' });
      service.restore(again);
      expect(service.weighIns()).toEqual([again]);
    });
  });
});
