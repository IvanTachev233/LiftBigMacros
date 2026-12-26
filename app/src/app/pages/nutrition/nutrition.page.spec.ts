import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { ActivatedRoute, ParamMap, convertToParamMap } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { NutrientTarget } from '../../core/nutrient-targets.service';
import { Nutrition } from '../../core/nutrition.service';
import { loadError } from '../../core/save-error';
import { pageDriver } from '../../shared/page.testing';
import { NO_GOAL, SERVER_ERROR, fakeGoal } from '../log/log.testing';
import { TODAY, trendsProviders } from '../trends/trends.testing';
import { NutritionPage } from './nutrition.page';
import { answerTargets, nutrientTarget, nutritionOf, nutritionUrl } from './nutrition.testing';

describe('NutritionPage', () => {
  let fixture: ComponentFixture<NutritionPage>;
  let page: ReturnType<typeof pageDriver>;
  let http: HttpTestingController;
  let route: { snapshot: { queryParamMap: ParamMap } };

  const texts = (selector: string) =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll(selector)).map((el) =>
      el.textContent!.replace(/\s+/g, ' ').trim(),
    );
  const create = (date?: string) => {
    if (date) route.snapshot.queryParamMap = convertToParamMap({ date });
    fixture = TestBed.createComponent(NutritionPage);
    page = pageDriver(fixture);
    fixture.detectChanges();
  };
  const answer = (nutrition: Nutrition, from = TODAY, to = from) => {
    http.expectOne({ method: 'GET', url: nutritionUrl(from, to) }).flush(nutrition);
    fixture.detectChanges();
  };
  const open = (nutrition: Nutrition, targets: NutrientTarget[] = [], goal = fakeGoal()) => {
    create();
    answerTargets(http, ...targets);
    http.expectOne(`/api/goals/${TODAY}`).flush(goal);
    answer(nutrition);
  };
  const choose = (value: string) => {
    page.el('ion-segment')!.dispatchEvent(new CustomEvent('ionChange', { detail: { value } }));
    fixture.detectChanges();
  };

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 11, 25, 7, 0));
    route = { snapshot: { queryParamMap: convertToParamMap({}) } };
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

  it("has a day's calories, macros and nutrients in their groups, against the targets", () => {
    open(nutritionOf(4, { kcal: 1800, proteinG: 140, fibreG: 18, saturatedFatG: 15, ironMg: 7 }), [
      nutrientTarget('fibreG'),
      nutrientTarget('saturatedFatG', { kind: 'MAX', amount: 20 }),
      nutrientTarget('ironMg', { kind: 'NONE', amount: null }),
    ]);
    expect(page.text('.when')).toBe('Today, 25 December 4 foods');
    expect(texts('h2')).toEqual(['Calories', 'Macros', 'Carbs', 'Fats', 'Minerals']);
    expect(texts('.line')).toEqual([
      'Calories 1,800 / 2,400 kcal 75%',
      'Protein 140 / 175 g 80%',
      'Fibre 18 / 30 g 60%',
      'Saturated 15 / max 20 g 75%',
      'Iron 7 mg No target',
    ]);
    expect(page.el('.no-data')).toBeTruthy();
  });

  it('says "at least" and from how many foods, where one has no value', () => {
    open(nutritionOf(6, { fibreG: [18.8, 4], ironMg: [2, 1] }), [nutrientTarget('fibreG')]);
    expect(texts('.nutrient')).toEqual([
      'Fibre at least 18.8 / 30 g 63% from 4 of 6 foods',
      'Iron at least 2 mg No target from 1 of 6 foods',
    ]);
  });

  it('lists what no food has a value for apart, as unknown is not 0', () => {
    open(nutritionOf(1, { kcal: 100, ironMg: 0 }));
    expect(texts('.nutrient-name')).toEqual(['Calories', 'Iron']);
    // Three macros and the other 50
    expect(page.text('.no-data-toggle')).toBe('No data for 53 nutrients');
    expect(texts('.missing')).toEqual([]);
    page.click('.no-data-toggle');
    expect(texts('.missing').length).toBe(53);
    expect(texts('.missing')).not.toContain('Iron –');
  });

  it('opens each value on the same day', () => {
    create('2026-12-24');
    answerTargets(http);
    http.expectOne('/api/goals/2026-12-24').flush(NO_GOAL);
    answer(nutritionOf(2, { ironMg: 3 }), '2026-12-24');
    expect(page.text('.when')).toBe('Yesterday, 24 December 2 foods');
    expect(page.el('a.nutrient')!.getAttribute('href')).toBe('/nutrition/ironMg?date=2026-12-24');
    // An average is over the days up to it
    choose('1W');
    answer(nutritionOf(9, { ironMg: 3 }), '2026-12-18', '2026-12-24');
  });

  it('has the daily average of a longer period, without today', () => {
    open(nutritionOf(4, { kcal: 1800 }));
    choose('1W');
    expect(page.el('.nutrient')).toBeNull();
    answer(nutritionOf(20, { kcal: 2100 }, { days: 5 }), '2026-12-18', '2026-12-24');
    expect(page.text('.when')).toBe('Daily average, 18 Dec – 24 Dec 2026 20 foods');
    expect(texts('.line')).toEqual(['Calories 2,100 / 2,400 kcal 88%']);
  });

  it('shows only the period chosen last', () => {
    open(nutritionOf(4, { kcal: 1800 }));
    choose('1W');
    const week = http.expectOne(nutritionUrl('2026-12-18', '2026-12-24'));
    choose('day');
    expect(week.cancelled).toBeTrue();
    answer(nutritionOf(4, { kcal: 1800 }));
    expect(page.text('.line')).toContain('1,800');
  });

  it('says that there is nothing', () => {
    open(nutritionOf(0));
    expect(page.text('.empty-note')).toBe('Nothing logged on this day.');
    choose('1M');
    answer(nutritionOf(0), '2026-11-24', '2026-12-24');
    expect(page.text('.empty-note')).toBe('No day in this period counts for an average yet.');
  });

  it('offers to try again when it could not be loaded', () => {
    create();
    answerTargets(http);
    http.expectOne(`/api/goals/${TODAY}`).flush(NO_GOAL);
    http.expectOne(nutritionUrl()).flush({}, SERVER_ERROR);
    fixture.detectChanges();
    expect(page.text('.load-error p')).toBe(loadError({ status: 500 } as never));
    page.click('.try-again');
    answer(nutritionOf(1, { kcal: 100 }));
    expect(page.el('.load-error')).toBeNull();
    expect(texts('.nutrient-name')).toEqual(['Calories']);
  });
});
