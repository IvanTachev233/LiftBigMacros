import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { SetGoal } from '../../core/goals.service';
import { SERVER_ERROR } from '../log/log.testing';
import { pageDriver } from '../../shared/page.testing';
import { PlanPage } from './plan.page';
import { TODAY, answerGoals, answerWeights, planProviders, setGoal } from './plan.testing';

describe('PlanPage', () => {
  let fixture: ComponentFixture<PlanPage>;
  let page: ReturnType<typeof pageDriver>;
  let http: HttpTestingController;
  const texts = (selector: string) =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll(selector)).map((el) =>
      el.textContent!.replace(/\s+/g, ' ').trim(),
    );
  const open = (goals: SetGoal[], weightsFrom: string | null = '2026-12-01') => {
    fixture.componentInstance.ionViewWillEnter();
    answerGoals(http, goals);
    answerWeights(http, weightsFrom);
    fixture.detectChanges();
  };

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 11, 25, 7, 0));
    TestBed.configureTestingModule({ providers: planProviders });
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PlanPage);
    page = pageDriver(fixture);
    fixture.detectChanges();
  });

  afterEach(() => {
    clearStoredSession();
    jasmine.clock().uninstall();
    http.verify();
  });

  it('offers to set the first goal', () => {
    open([], null);
    expect(page.text('.empty-state h2')).toBe('No goal yet');
    expect(page.text('.empty-state .new-goal')).toBe('Set a goal');
    expect(page.el('.current')).toBeNull();
  });

  it('shows how far a goal to gain has come, its speed and its end', () => {
    // 24 days at 0.01 kg make 70.24 of 72
    open([setGoal({ kind: 'GAIN', targetWeightKg: 72, speedKgPerWeek: 0.25 })]);
    expect(page.text('.goal-head')).toBe('Gain weight 12% done');
    expect(page.text('.current > .text-secondary')).toBe('Since 1 December 2026');
    expect(page.text('.bar-now')).toBe('70.2 kg now');
    expect(texts('.bar-ends p')).toEqual(['70.0 kg Start', '72.0 kg Target']);
    expect(page.el('.done')!.style.width).toBe('12%');
    // 1.76 kg at 0.25 a week are 49 days
    expect(texts('.facts dd')).toEqual(['0.25 kg a week', '0.36% of body weight', '12 Feb 2027', '7 weeks left']);
    expect(texts('.values dd')).toEqual(['2,400 kcal', '175 g', '65 g', '280 g']);
    expect(page.el('.past-goal')).toBeNull();
  });

  it('says so once the target is reached', () => {
    open([setGoal({ kind: 'GAIN', targetWeightKg: 70.2 })]);
    expect(page.text('.goal-head')).toBe('Gain weight 100% done');
    expect(texts('.facts dd').slice(2)).toEqual(['Reached', 'You are at your target weight']);
  });

  it('shows the range of a goal to maintain, and its calories as one', () => {
    open([setGoal({ kind: 'MAINTAIN', targetWeightKg: 70, speedKgPerWeek: null })]);
    expect(page.text('.goal-head')).toBe('Maintain weight In range');
    expect(page.text('.current > .text-secondary')).toBe('Stay between 69.3 and 70.7 kg');
    expect(texts('.bar-ends p')).toEqual(['69.3 kg Lowest', '70.7 kg Highest']);
    expect(texts('.facts dd')).toEqual(['70.0 kg', '+0.2 kg']);
    expect(page.text('.targets h4')).toBe('Daily targets 2,275–2,525 kcal');
    expect(texts('.values dd')).toEqual(['175 g', '65 g', '280 g']);
  });

  it('keeps the mark on the bar when the weight is far out of the range', () => {
    open([setGoal({ kind: 'MAINTAIN', targetWeightKg: 60, speedKgPerWeek: null })]);
    expect(page.text('.range-state')).toBe('Above range');
    expect(page.el('.range-bar .knob')!.style.left).toBe('97%');
  });

  it('lists the goals before it, each a link to its own page', () => {
    open([
      setGoal({ since: '2026-12-20' }),
      setGoal({
        since: '2026-12-10',
        endsOn: '2026-12-19',
        kind: 'MAINTAIN',
        targetWeightKg: 70,
        speedKgPerWeek: null,
      }),
      setGoal({ endsOn: '2026-12-09' }),
    ]);
    expect(texts('.past-goal')).toEqual([
      'Maintain 10 Dec – 19 Dec 2026 70.1 → 70.2 kg On target',
      'Lose 1 Dec – 9 Dec 2026 70.0 → 70.1 kg 0% done',
    ]);
    expect(page.el<HTMLAnchorElement>('.past-goal')!.getAttribute('href')).toBe('/plan/goals/2026-12-10');
  });

  it('keeps the goal and its targets when every weigh-in was deleted', () => {
    open([setGoal()], null);
    expect(page.text('.goal-head')).toBe('Lose weight');
    expect(page.el('.facts')).toBeNull();
    expect(texts('.values dd').length).toBe(4);
    expect(page.el('.edit-goal')).not.toBeNull();
  });

  it('says that it could not be loaded, and tries again', () => {
    fixture.componentInstance.ionViewWillEnter();
    fixture.detectChanges();
    expect(page.el('ion-spinner')).not.toBeNull();
    http.expectOne('/api/goals').flush(null, SERVER_ERROR);
    http.match(`/api/goals/${TODAY}`);
    answerWeights(http, null);
    fixture.detectChanges();
    expect(page.el('ion-spinner')).toBeNull();
    expect(page.el('.empty-state')).toBeNull();
    page.click('.try-again');
    answerGoals(http, [setGoal()]);
    answerWeights(http, '2026-12-01');
    fixture.detectChanges();
    expect(page.el('[role="alert"]')).toBeNull();
    expect(page.el('.current')).not.toBeNull();
  });
});
