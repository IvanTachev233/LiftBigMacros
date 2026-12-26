import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Type } from '@angular/core';
import { By } from '@angular/platform-browser';
import { HttpTestingController } from '@angular/common/http/testing';
import { ActivatedRoute } from '@angular/router';
import { BaseChartDirective } from 'ng2-charts';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { SetGoal } from '../../core/goals.service';
import { IntakeDay } from '../../core/nutrition.service';
import { loadError } from '../../core/save-error';
import { pageDriver } from '../../shared/page.testing';
import { addDays } from '../log/days';
import { SERVER_ERROR } from '../log/log.testing';
import { answerGoals, answerWeights, setGoal } from '../plan/plan.testing';
import { answerIntake, intakeDay, nutritionUrl } from '../nutrition/nutrition.testing';
import { EnergyBalancePage } from './energy-balance.page';
import { GoalProgressPage } from './goal-progress.page';
import { HabitPage } from './habit.page';
import { MacrosPage } from './macros.page';
import { TODAY, expectEstimates, expectLoad, fakeEstimates, trendsProviders, weighIn } from './trends.testing';

/** The pages behind the Dashboard's cards that are made from more than the weigh-ins */
describe('The chart pages', () => {
  let fixture: ComponentFixture<{ ionViewWillEnter(): void }>;
  let page: ReturnType<typeof pageDriver>;
  let http: HttpTestingController;
  let route: { snapshot: { data: { habit: string } } };

  const texts = (selector: string) =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll(selector)).map((el) =>
      el.textContent!.replace(/\s+/g, ' ').trim(),
    );
  const create = (type: Type<{ ionViewWillEnter(): void }>) => {
    fixture = TestBed.createComponent(type);
    page = pageDriver(fixture);
    fixture.componentInstance.ionViewWillEnter();
    fixture.detectChanges();
  };
  const choose = (range: string) => {
    page.el('ion-segment')!.dispatchEvent(new CustomEvent('ionChange', { detail: { value: range } }));
    fixture.detectChanges();
  };
  const values = () => {
    const { data } = fixture.debugElement.query(By.directive(BaseChartDirective)).injector.get(BaseChartDirective);
    const byName: Record<string, (number | null)[]> = {};
    for (const { label, data: points } of data!.datasets) byName[label!] = points as (number | null)[];
    return byName;
  };
  /** 2,000 kcal on each day before today */
  const daysOfFood = (count: number): IntakeDay[] =>
    Array.from({ length: count }, (_, i) => intakeDay(addDays(TODAY, i - count), 2000));

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 11, 25, 7, 0));
    route = { snapshot: { data: { habit: 'weigh-ins' } } };
    TestBed.configureTestingModule({
      providers: [...trendsProviders, { provide: ActivatedRoute, useValue: route }],
    });
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    clearStoredSession();
    jasmine.clock().uninstall();
    http.verify();
  });

  describe('Energy balance', () => {
    const open = (estimates: number, intake: IntakeDay[]) => {
      create(EnergyBalancePage);
      expectLoad(http).answer([weighIn('2026-12-01', 70)]);
      expectEstimates(http).answer(fakeEstimates(Array(estimates).fill('CONFIDENT')), estimates ? null : 'WEIGH_IN');
      answerIntake(http, intake);
      fixture.detectChanges();
    };

    it('needs an estimate', () => {
      open(0, daysOfFood(3));
      expect(page.text('.empty-note')).toBe('The estimate starts with your first weigh-in.');
      expect(page.el('canvas')).toBeNull();
    });

    it('has the last seven days one by one, with what is missing named', () => {
      // 2,500 kcal on the 23rd, 2,520 today
      open(3, [
        intakeDay('2026-12-23', 2000),
        intakeDay('2026-12-24', 2700, { partlyLogged: true }),
      ]);
      expect(texts('.detail-row')).toEqual([
        'Today so far Nothing logged –',
        'Thursday 24 Dec 2,700 eaten, 2,510 burned. Partly logged +190 kcal',
        'Wednesday 23 Dec 2,000 eaten, 2,500 burned −500 kcal',
        'Tuesday 22 Dec Nothing logged –',
        'Monday 21 Dec Nothing logged –',
        'Sunday 20 Dec Nothing logged –',
        'Saturday 19 Dec Nothing logged –',
      ]);
      expect(values()['Eaten']).toEqual([null, null, null, null, 2000, 2700, null]);
      expect(values()['Burned']).toEqual([null, null, null, null, 2500, 2510, 2520]);
      // The estimate's own for the week; the partly logged day is not averaged
      expect(texts('.figure')).toEqual(['Average deficit 400 kcal', 'Average intake 2,000 kcal']);
      expect(page.text('.period')).toBe('Averages of 18 Dec – 24 Dec 2026');
    });

    it('has a bar a week over many days, and averages what counts', () => {
      open(60, daysOfFood(59));
      choose('All');
      expect(texts('.legend li')).toEqual(['Intake, average by week', 'Expenditure']);
      expect(values()['Eaten'].length).toBe(9);
      expect(values()['Eaten'].every((value) => value === 2000)).toBeTrue();
      // From 2,500 to 3,080 kcal burned, 2,000 eaten
      expect(texts('.figure')).toEqual(['Average deficit 790 kcal', 'Average intake 2,000 kcal']);
    });

    it('says what could not be loaded', () => {
      create(EnergyBalancePage);
      expectLoad(http).answer([]);
      expectEstimates(http).answer([], 'WEIGH_IN');
      http.expectOne(`/api/nutrition/days?to=${TODAY}`).flush({}, SERVER_ERROR);
      http.expectOne(nutritionUrl());
      fixture.detectChanges();
      expect(page.text('.load-error p')).toBe(loadError({ status: 500 } as never));
      page.click('.try-again');
      http.match(() => true);
    });
  });

  describe('Macros', () => {
    const open = (intake: IntakeDay[], goals: SetGoal[] = [setGoal()]) => {
      create(MacrosPage);
      answerIntake(http, intake);
      answerGoals(http, goals);
      fixture.detectChanges();
    };

    it('starts with the first food', () => {
      open([]);
      expect(page.text('.empty-note')).toBe('Log your first food to see your macros.');
      expect(page.el('canvas')).toBeNull();
    });

    it('has the calories of each macro by day, and the averages against the targets', () => {
      open([...daysOfFood(2), intakeDay(TODAY, 100, { proteinG: null })]);
      expect(values()['Protein']).toEqual([null, null, null, null, 400, 400, null]);
      expect(values()['Fat']).toEqual([null, null, null, null, 450, 450, 450]);
      expect(values()['Carbs']).toEqual([null, null, null, null, 800, 800, 800]);
      expect(values()['Target'][0]).toBe(2400);
      expect(texts('.figure')).toEqual(['Average 2,000 kcal', 'Target 2,400 kcal']);
      expect(texts('.line')).toEqual(['Protein 100 / 175 g 57%', 'Fat 50 / 65 g 77%', 'Carbs 200 / 280 g 71%']);
      expect(texts('.legend li')).toEqual(['Protein', 'Fat', 'Carbs', 'Target']);
    });

    it('does without targets', () => {
      open(daysOfFood(2), []);
      expect(values()['Target']).toBeUndefined();
      expect(texts('.figure')).toEqual(['Average 2,000 kcal']);
      expect(page.text('h2')).toBe('Averages');
      expect(texts('.legend li')).toEqual(['Protein', 'Fat', 'Carbs']);
    });

    it('has no average before a day is over', () => {
      open([intakeDay(TODAY, 900)]);
      expect(texts('.figure')[0]).toBe('Average – kcal');
      expect(page.el('app-nutrient-rows')).toBeNull();
      choose('All');
      expect(page.text('.period')).toBe('');
    });

    it('has a bar a month over a year', () => {
      open(daysOfFood(300));
      choose('1Y');
      expect(values()['Fat'].length).toBe(13);
      expect(page.el('canvas')!.getAttribute('aria-label')).toContain('by month');
    });
  });

  describe('Goal progress', () => {
    const open = (goals: SetGoal[], weightsFrom: string | null = '2026-12-01') => {
      create(GoalProgressPage);
      answerGoals(http, goals);
      answerWeights(http, weightsFrom);
      // Asked for with the weigh-ins only where something shows it
      http.match(({ url }) => url.startsWith('/api/expenditure'));
      fixture.detectChanges();
    };

    it('asks for a goal, and then for a weigh-in', () => {
      open([]);
      expect(page.text('.empty-note')).toBe('Set a goal to see your progress.');
      expect(page.text('.set-goal')).toBe('Set a goal');
    });

    it('waits for the first weigh-in', () => {
      open([setGoal()], null);
      expect(page.text('.empty-note')).toBe('Your progress starts with your first weigh-in.');
      expect(page.el('.set-goal')).toBeNull();
    });

    it('has the goal against its plan', () => {
      // 70 kg on the 1st, 70.24 now, 0.25 kg a week
      open([setGoal({ kind: 'GAIN', targetWeightKg: 72, speedKgPerWeek: 0.25 })]);
      expect(texts('.figure')).toEqual(['Done 12 %', 'Trend weight 70.2 kg']);
      expect(texts('.detail-row')).toEqual([
        'Start weight 1 December 2026 70.0 kg',
        'Target weight 72.0 kg',
        'Still to go 1.8 kg',
        'Planned for today 70.9 kg',
        'Behind plan 0.7 kg',
        'Estimated end 12 Feb 2027',
      ]);
      expect(texts('.legend li')).toEqual(['Trend weight', 'Planned', 'Target']);
      // The target is past the end of a shorter range
      choose('1W');
      expect(texts('.legend li')).toEqual(['Trend weight', 'Planned']);
    });

    it('is ahead of the plan or on it, by the figures as they are shown', () => {
      const against = () => texts('.detail-row')[4];
      open([setGoal({ kind: 'GAIN', targetWeightKg: 72, speedKgPerWeek: 0.07 })]);
      expect(against()).toBe('Against plan 0.0 kg');
    });

    it('has the range to stay in for a weight to keep', () => {
      open([setGoal({ kind: 'MAINTAIN', targetWeightKg: 70, speedKgPerWeek: null })]);
      expect(texts('.figure')).toEqual(['Against target +0.2 kg', 'Trend weight 70.2 kg']);
      expect(texts('.detail-row')[2]).toMatch(/^Range to stay in \d+\.\d–\d+\.\d kg$/);
    });
  });

  describe('Habits', () => {
    const openFood = (intake: IntakeDay[]) => {
      route.snapshot.data.habit = 'food-logging';
      create(HabitPage);
      answerIntake(http, intake);
      fixture.detectChanges();
    };
    const looks = (look: string) => texts(`.month .${look} > [aria-hidden]`);

    it('show the days with food in a month', () => {
      openFood([
        intakeDay('2026-11-30', 2000),
        intakeDay('2026-12-22', 2000),
        intakeDay('2026-12-23', 900, { partlyLogged: true }),
        intakeDay('2026-12-24', 2000),
      ]);
      expect(page.text('ion-title')).toBe('Food logging');
      expect(texts('.figure')).toEqual(['This week 3/7 days', 'Longest streak 3 days']);
      expect(page.text('.period')).toBe('21 Dec – 27 Dec 2026');
      expect(looks('done')).toEqual(['22', '24']);
      expect(looks('half')).toEqual(['23']);
      expect(looks('later')).toEqual(['26', '27', '28', '29', '30', '31']);
      expect(texts('.month .half .visually-hidden')).toEqual(['23 December 2026, partly logged']);
      expect(texts('.detail-row')).toEqual([
        'Current streak 3 days',
        'December 3 of 25 days',
        'Partly logged in December 1 day',
      ]);
    });

    it('go back to the month of the first mark, and no further than this one', () => {
      openFood([intakeDay('2026-11-30', 2000)]);
      const can = (button: string) => !page.el<HTMLButtonElement>(button)!.disabled;
      expect([can('.previous'), can('.next')]).toEqual([true, false]);
      page.click('.previous');
      expect(page.text('.calendar h2')).toBe('November 2026');
      expect(texts('.detail-row')[1]).toBe('November 1 of 1 days');
      expect([can('.previous'), can('.next')]).toEqual([false, true]);
      page.click('.next');
      expect(page.text('.calendar h2')).toBe('December 2026');
    });

    it('show the days with a weigh-in, which are never half', () => {
      create(HabitPage);
      expectLoad(http).answer([weighIn(TODAY, 70)]);
      http.match(({ url }) => url.startsWith('/api/expenditure'));
      fixture.detectChanges();
      expect(page.text('ion-title')).toBe('Weigh-ins');
      expect(looks('done')).toEqual(['25']);
      expect(texts('.marks li')).toEqual(['Logged', 'Not logged']);
      expect(texts('.detail-row')).toEqual(['Current streak 1 day', 'December 1 of 1 days']);
    });

    it('are empty before the first', () => {
      openFood([]);
      expect(texts('.figure')).toEqual(['This week 0/7 days', 'Longest streak 0 days']);
      expect(looks('done')).toEqual([]);
    });
  });
});
