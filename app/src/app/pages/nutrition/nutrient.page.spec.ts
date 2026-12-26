import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { HttpTestingController } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { BaseChartDirective } from 'ng2-charts';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { LogEntry } from '../../core/food-log.service';
import { NutrientTarget } from '../../core/nutrient-targets.service';
import { IntakeDay, ValueDay } from '../../core/nutrition.service';
import { loadError } from '../../core/save-error';
import { pageDriver } from '../../shared/page.testing';
import { BottomSheetService } from '../../shared/ui/bottom-sheet.service';
import { NO_GOAL, SERVER_ERROR, fakeDay, fakeEntry, fakeGoal } from '../log/log.testing';
import { TODAY, trendsProviders } from '../trends/trends.testing';
import { NutrientPage } from './nutrient.page';
import { answerTargets, intakeDay, nutrientTarget, nutritionOf, nutritionUrl } from './nutrition.testing';
import { TargetSheetComponent } from './target-sheet.component';

const valueDay = (date: string, amount: number, known = 2, of = 2): ValueDay => ({
  date,
  partlyLogged: false,
  amount,
  known,
  of,
});

interface Answers {
  days?: ValueDay[];
  entries?: LogEntry[];
  intake?: IntakeDay[];
  targets?: NutrientTarget[];
}

describe('NutrientPage', () => {
  let fixture: ComponentFixture<NutrientPage>;
  let page: ReturnType<typeof pageDriver>;
  let http: HttpTestingController;
  let route: { snapshot?: unknown };

  const texts = (selector: string) =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll(selector)).map((el) =>
      el.textContent!.replace(/\s+/g, ' ').trim(),
    );
  const create = (value: string, date?: string) => {
    const snapshot = {
      paramMap: convertToParamMap({ value }),
      queryParamMap: convertToParamMap(date ? { date } : {}),
    };
    route.snapshot = snapshot;
    fixture = TestBed.createComponent(NutrientPage);
    page = pageDriver(fixture);
    fixture.detectChanges();
  };
  const answer = (value: string, { days = [], entries = [], intake = [], targets = [] }: Answers = {}) => {
    http.expectOne(`/api/nutrition/days/${value}?to=${TODAY}`).flush(days);
    http.expectOne(`/api/days/${TODAY}`).flush(fakeDay(entries));
    const today = days.find(({ date }) => date === TODAY);
    const sums = today ? { [value]: [today.amount, today.known] as [number, number] } : {};
    // The page's own and the one that the Dashboard's figures share
    for (const req of http.match(nutritionUrl())) req.flush(nutritionOf(today?.of ?? 0, sums));
    http.expectOne(`/api/nutrition/days?to=${TODAY}`).flush(intake);
    answerTargets(http, ...targets);
    http.expectOne(`/api/goals/${TODAY}`).flush(fakeGoal());
    fixture.detectChanges();
  };
  const average = (from: string, sums: Parameters<typeof nutritionOf>[1], foods = 4) => {
    http.expectOne(nutritionUrl(from, '2026-12-24')).flush(nutritionOf(foods, sums));
    fixture.detectChanges();
  };
  const bars = () => fixture.debugElement.query(By.directive(BaseChartDirective)).injector.get(BaseChartDirective).data!;

  const days = [valueDay('2026-12-23', 10), valueDay('2026-12-24', 0, 0), valueDay(TODAY, 4.6, 2, 6)];
  const intake = [intakeDay('2026-12-23', 2000), intakeDay('2026-12-24', 2000), intakeDay(TODAY, 900)];

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 11, 25, 7, 0));
    route = {};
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

  it("shows today's amount, the average and a bar a day, where a day without a value has none", () => {
    create('ironMg');
    answer('ironMg', { days, intake, targets: [nutrientTarget('ironMg', { kind: 'MIN', amount: 14 })] });
    average('2026-12-18', { ironMg: [10, 3] });
    expect(page.text('ion-title')).toBe('Iron');
    expect(texts('.figure')).toEqual(['Today at least 4.6 mg', 'Average at least 10 mg']);
    expect(page.text('.period')).toBe('Average of 18 Dec – 24 Dec 2026');
    const [line, iron] = [bars().datasets.find(({ label }) => label === 'Target')!, bars().datasets.find(({ label }) => label === 'Iron')!];
    expect(iron.data as unknown[]).toEqual([null, null, null, null, 10, null, 4.6]);
    expect(new Set(line.data as number[])).toEqual(new Set([14]));
    expect(page.el('canvas')!.getAttribute('aria-label')).toBe(
      'Iron by day, 19 Dec – 25 Dec 2026. Today at least 4.6 mg, average at least 10 mg.',
    );
  });

  it('says where it came from, and which foods have no value for it', () => {
    create('ironMg');
    answer('ironMg', {
      days,
      intake,
      entries: [
        fakeEntry({ id: '1', name: 'Oats', nutrients: { ironMg: 1.6 } }),
        fakeEntry({ id: '2', name: 'Lentils', nutrients: { ironMg: 3 } }),
        fakeEntry({ id: '3', name: 'Soup' }),
        fakeEntry({ id: '4', name: 'Cake' }),
      ],
    });
    average('2026-12-18', {});
    expect(texts('h2')).toEqual(['Target', 'Where it came from today']);
    expect(texts('.sources li')).toEqual(['Lentils 3 mg 65%', 'Oats 1.6 mg 35%']);
    expect(page.text('.without')).toBe('No value for Soup and Cake. The real total is higher.');
  });

  it('has nothing to show before the first food', () => {
    create('ironMg');
    answer('ironMg');
    average('2026-12-18', {}, 0);
    expect(texts('.figure')).toEqual(['Today – mg', 'Average – mg']);
    expect(texts('h2')).toEqual(['Target']);
  });

  it('averages the range that is chosen, and has a bar a week over many days', () => {
    create('ironMg');
    answer('ironMg', { days: [valueDay('2026-10-01', 9), ...days], intake });
    average('2026-12-18', { ironMg: 10 });
    page.el('ion-segment')!.dispatchEvent(new CustomEvent('ionChange', { detail: { value: 'All' } }));
    fixture.detectChanges();
    average('2026-10-01', { ironMg: 9.5 });
    expect(texts('.figure')[1]).toBe('Average 9.5 mg');
    expect(page.el('canvas')!.getAttribute('aria-label')).toContain('Iron by week, 1 Oct – 25 Dec 2026.');
  });

  it("opens the sheet for a nutrient's own target", () => {
    const openSheet = spyOn(TestBed.inject(BottomSheetService), 'open').and.resolveTo({ role: 'cancel' });
    create('saturatedFatG');
    const target = nutrientTarget('saturatedFatG', { kind: 'MAX', amount: 20 });
    answer('saturatedFatG', { targets: [target] });
    average('2026-12-18', {});
    expect(page.text('.target > div')).toBe('Stay below 20 g a day');
    page.click('.edit-target');
    expect(openSheet).toHaveBeenCalledTimes(1);
    expect(openSheet.calls.mostRecent().args[0]).toBe(TargetSheetComponent);
    expect(openSheet.calls.mostRecent().args[1]).toEqual(
      jasmine.objectContaining({ label: 'Saturated fat target', props: jasmine.objectContaining({ target }) }),
    );
  });

  it('leaves the target of a macro to the goal', () => {
    create('proteinG');
    answer('proteinG', { days: [valueDay(TODAY, 120)] });
    average('2026-12-18', {});
    expect(page.text('.target > div')).toBe('Set by your goal 175 g a day');
    expect(page.text('.target a')).toBe('Open Plan');
    expect(page.el('.edit-target')).toBeNull();
  });

  it('is about the day it was opened for', () => {
    create('ironMg', '2026-12-23');
    http.expectOne(`/api/nutrition/days/ironMg?to=${TODAY}`).flush(days);
    http.expectOne('/api/days/2026-12-23').flush(fakeDay([fakeEntry({ nutrients: { ironMg: 10 } })], { date: '2026-12-23' }));
    http.expectOne(nutritionUrl('2026-12-23')).flush(nutritionOf(2, { ironMg: 10 }));
    http.expectOne('/api/goals/2026-12-23').flush(NO_GOAL);
    http.expectOne(`/api/nutrition/days?to=${TODAY}`).flush(intake);
    http.expectOne(nutritionUrl()).flush(nutritionOf(0));
    answerTargets(http);
    fixture.detectChanges();
    average('2026-12-18', { ironMg: 10 });
    expect(texts('.figure')[0]).toBe('Wed 23 Dec 10 mg');
    expect(texts('h2')[1]).toBe('Where it came from on Wed 23 Dec');
  });

  it('knows no other nutrient', () => {
    create('happinessMg');
    expect(page.text('[role="alert"]')).toBe('There is no such nutrient.');
  });

  it('offers to try again when it could not be loaded', () => {
    create('ironMg');
    http.expectOne(`/api/nutrition/days/ironMg?to=${TODAY}`).flush({}, SERVER_ERROR);
    http.match(() => true);
    fixture.detectChanges();
    expect(page.text('.load-error p')).toBe(loadError({ status: 500 } as never));
    page.click('.try-again');
    answer('ironMg', { days, intake });
    average('2026-12-18', {});
    expect(page.el('.load-error')).toBeNull();
    expect(page.el('canvas')).toBeTruthy();
  });
});
