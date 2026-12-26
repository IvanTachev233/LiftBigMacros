import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { SetGoal } from '../../core/goals.service';
import { pageDriver } from '../../shared/page.testing';
import { GoalChartComponent } from './goal-chart.component';
import { PastGoalPage } from './past-goal.page';
import { answerGoals, answerWeights, planProviders, setGoal } from './plan.testing';

describe('PastGoalPage', () => {
  let fixture: ComponentFixture<PastGoalPage>;
  let page: ReturnType<typeof pageDriver>;
  let http: HttpTestingController;
  const texts = (selector: string) =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll(selector)).map((el) =>
      el.textContent!.replace(/\s+/g, ' ').trim(),
    );
  const open = (goal: SetGoal, weightsFrom: string | null = '2026-12-01') => {
    fixture.componentInstance.ionViewWillEnter();
    answerGoals(http, [setGoal({ since: '2026-12-16' }), goal]);
    answerWeights(http, weightsFrom);
    fixture.detectChanges();
  };

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 11, 25, 7, 0));
    const snapshot = { paramMap: convertToParamMap({ since: '2026-12-01' }) };
    TestBed.configureTestingModule({
      providers: [...planProviders, { provide: ActivatedRoute, useValue: { snapshot } }],
    });
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PastGoalPage);
    page = pageDriver(fixture);
    fixture.detectChanges();
  });

  afterEach(() => {
    clearStoredSession();
    jasmine.clock().uninstall();
    http.verify();
  });

  it('shows what changed, over its own days, with the trend against the plan', () => {
    open(
      setGoal({
        endsOn: '2026-12-15',
        kind: 'GAIN',
        targetWeightKg: 71,
        speedKgPerWeek: 0.7,
      }),
    );
    expect(page.text('ion-title')).toBe('Gain weight');
    expect(texts('.figure')).toEqual(['Change +0.1 kg', 'Done 14 %']);
    expect(page.text('.period')).toBe('1 Dec 2026 – 15 Dec 2026');
    expect(texts('dl > div')).toEqual([
      'Start weight 70.0 kg',
      'Target weight 71.0 kg',
      'End weight 70.1 kg',
      'Length 2 weeks',
      'Average speed 0.07 kg a week',
    ]);
    const chart = fixture.debugElement.query(By.directive(GoalChartComponent)).componentInstance as GoalChartComponent;
    const [trend, planned] = chart.config().data.datasets.map(({ data }) => data as { x: number; y: number }[]);
    expect(trend.length).toBe(15);
    expect(trend[14].y).toBeCloseTo(70.14, 5);
    expect(planned[7].y).toBeCloseTo(70.7, 5);
    expect(planned[14].y).toBe(71);
  });

  it('shows weight that went the other way with a minus', () => {
    open(setGoal({ endsOn: '2026-12-15' }));
    expect(texts('.figure')[1]).toBe('Done 0 %');
    expect(texts('dl > div')[4]).toBe('Average speed −0.07 kg a week');
  });

  it('says how maintaining ended instead of a share', () => {
    open(
      setGoal({
        endsOn: '2026-12-15',
        kind: 'MAINTAIN',
        targetWeightKg: 70,
        speedKgPerWeek: null,
      }),
    );
    expect(texts('.figure')[1]).toBe('Result On target');
    expect(texts('dl dt')).toEqual(['Start weight', 'Target weight', 'End weight', 'Length']);
  });

  it('has nothing to show without a weigh-in, or for an address of no goal', () => {
    open(setGoal({ endsOn: '2026-12-15' }), null);
    expect(page.text('[role="alert"]')).toBe('There is nothing to show for this goal.');
    open(setGoal({ since: '2026-11-01', endsOn: '2026-12-15' }));
    expect(page.text('[role="alert"]')).toBe('There is nothing to show for this goal.');
  });
});
