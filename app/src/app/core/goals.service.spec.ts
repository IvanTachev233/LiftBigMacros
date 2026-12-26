import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { HttpTestingController } from '@angular/common/http/testing';
import { NO_GOAL, SERVER_ERROR, fakeGoal } from '../pages/log/log.testing';
import { TODAY, answerGoals, planProviders, setGoal } from '../pages/plan/plan.testing';
import { AuthService } from './auth.service';
import { clearStoredSession, fakeToken } from './auth.testing';
import { DayGoal, GoalsService } from './goals.service';
import { loadError } from './save-error';

describe('GoalsService', () => {
  let service: GoalsService;
  let http: HttpTestingController;
  const { since: _, endsOn: __, ...choice } = setGoal();
  const day = (date: string) => http.expectOne({ method: 'GET', url: `/api/goals/${date}` });

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 11, 25, 23, 50));
    TestBed.configureTestingModule({ providers: planProviders });
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(GoalsService);
  });

  afterEach(() => {
    clearStoredSession();
    jasmine.clock().uninstall();
    http.verify();
  });

  it('keeps what holds on each day that was asked for', () => {
    service.load('2026-12-01').subscribe();
    expect(service.on('2026-12-01')).toBeUndefined();
    day('2026-12-01').flush(NO_GOAL);
    expect(service.on('2026-12-01')).toEqual(NO_GOAL);
    expect(service.on(TODAY)).toBeUndefined();
  });

  it("loads every goal and today's targets, and says why that failed until the next try", () => {
    expect(service.all()).toBeNull();
    service.refresh();
    http.expectOne('/api/goals').flush(null, SERVER_ERROR);
    http.match(`/api/goals/${TODAY}`);
    expect(service.error()).toBe(loadError({ status: 500 } as HttpErrorResponse));
    expect(service.all()).toBeNull();

    service.refresh();
    expect(service.error()).toBe('');
    answerGoals(http, [setGoal()]);
    expect(service.all()).toEqual([setGoal()]);
    expect(service.on(TODAY)).toEqual(fakeGoal());
  });

  it('saves from today on, keeps the days before, and answers once the list has it', () => {
    for (const date of ['2026-12-24', TODAY, '2026-12-26']) {
      service.load(date).subscribe();
      day(date).flush(NO_GOAL);
    }
    let saved: DayGoal | undefined;
    service.save(choice, { edited: true }).subscribe((answer) => (saved = answer));
    const put = http.expectOne({ method: 'PUT', url: `/api/goals/${TODAY}` });
    expect(put.request.body).toEqual({ ...choice, edited: true });
    put.flush({ ...fakeGoal(), warnings: [] });
    expect(service.on('2026-12-24')).toEqual(NO_GOAL);
    expect(service.on(TODAY)).toEqual(fakeGoal());
    expect(service.on('2026-12-26')).toBeUndefined();
    expect(saved).toBeUndefined();
    answerGoals(http, [setGoal()]);
    expect(saved).toEqual(fakeGoal());
    expect(service.all()).toEqual([setGoal()]);
  });

  it('counts a goal as saved when only the list failed to load, and shows no old one', () => {
    service.refresh();
    answerGoals(http, [setGoal()]);
    let saved = false;
    service.save(choice, { edited: false }).subscribe(() => (saved = true));
    http.expectOne({ method: 'PUT', url: `/api/goals/${TODAY}` }).flush(fakeGoal());
    http.expectOne('/api/goals').flush(null, SERVER_ERROR);
    http.match(`/api/goals/${TODAY}`);
    expect(saved).toBeTrue();
    expect(service.all()).toBeNull();
    expect(service.error()).not.toBe('');
  });

  it('starts anew for another user, and tells them nothing of what the last one asked for', () => {
    service.refresh();
    answerGoals(http, [setGoal()]);
    const answer = jasmine.createSpy('answer');
    service.save(choice, { edited: false }).subscribe({ next: answer, error: answer });
    const put = http.expectOne({ method: 'PUT', url: `/api/goals/${TODAY}` });
    TestBed.inject(AuthService).setSession(fakeToken({ id: 'u2', email: 'sam@example.com' }), 'r2');
    expect(service.all()).toBeNull();
    expect(service.on(TODAY)).toBeUndefined();
    put.flush(fakeGoal());
    expect(answer).not.toHaveBeenCalled();
    expect(service.on(TODAY)).toBeUndefined();
  });
});
