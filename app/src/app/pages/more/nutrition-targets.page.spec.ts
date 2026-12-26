import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { DayGoal } from '../../core/goals.service';
import { loadError, saveError } from '../../core/save-error';
import { pageDriver } from '../../shared/page.testing';
import { BottomSheetService } from '../../shared/ui/bottom-sheet.service';
import { NoticeService } from '../../shared/ui/notice.service';
import { OverflowMenuService } from '../../shared/ui/overflow-menu.service';
import { NO_CONTENT, NO_GOAL, SERVER_ERROR, fakeGoal, goalRequests } from '../log/log.testing';
import { answerTargets, nutrientTarget } from '../nutrition/nutrition.testing';
import { TargetSheetComponent } from '../nutrition/target-sheet.component';
import { NutritionTargetsPage } from './nutrition-targets.page';
import { moreProviders } from './more.testing';

describe('NutritionTargetsPage', () => {
  let fixture: ComponentFixture<NutritionTargetsPage>;
  let page: ReturnType<typeof pageDriver>;
  let http: HttpTestingController;
  let notice: jasmine.Spy;

  const NONE = { kind: 'NONE', amount: null } as const;
  const fibre = nutrientTarget('fibreG', { kind: 'MIN', amount: 25 }, { kind: 'MIN', amount: 30 });
  const sugars = nutrientTarget('sugarsG', NONE);

  const text = (el: Element) => el.textContent!.replace(/\s+/g, ' ').trim();
  const row = (nutrient: string) => page.el(`[data-nutrient="${nutrient}"]`)!;
  const toggle = (nutrient: string) => row(nutrient).parentElement!.querySelector<HTMLIonToggleElement>('ion-toggle')!;
  /** As Ionic does: it changes by itself, then says so */
  const flip = (nutrient: string) => {
    const el = toggle(nutrient);
    el.checked = !el.checked;
    el.dispatchEvent(new CustomEvent('ionChange', { detail: { checked: el.checked } }));
    fixture.detectChanges();
  };
  const put = (nutrient: string) => http.expectOne({ method: 'PUT', url: `/api/nutrient-targets/${nutrient}` });
  const open = (goal: DayGoal = fakeGoal()) => {
    answerTargets(http, fibre, sugars);
    goalRequests(http).forEach((req) => req.flush(goal));
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: moreProviders });
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    http = TestBed.inject(HttpTestingController);
    notice = spyOn(TestBed.inject(NoticeService), 'error').and.resolveTo();
    spyOn(TestBed.inject(NoticeService), 'clear');
    fixture = TestBed.createComponent(NutritionTargetsPage);
    page = pageDriver(fixture);
    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    clearStoredSession();
  });

  it('has those of the goal, which are changed in Plan, and those of the nutrients with a switch', () => {
    open();
    const byGoal = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('a.by-goal'));
    expect(byGoal.slice(0, 4).map(text)).toEqual([
      'Calories 2,400 kcal, set by your goal',
      'Protein 175 g, set by your goal',
      'Fat 65 g, set by your goal',
      'Carbs 280 g, set by your goal',
    ]);
    expect(byGoal[0].getAttribute('href')).toBe('/plan');
    expect(text(row('fibreG'))).toBe('Fibre Reach at least 25 g');
    expect(toggle('fibreG').checked).toBeTrue();
    expect(toggle('fibreG').getAttribute('aria-label')).toBe('Target for Fibre');
    expect(text(row('sugarsG'))).toBe('Sugars No target');
    expect(toggle('sugarsG').checked).toBeFalse();
  });

  it('says where those of the goal are set when there is none', () => {
    open(NO_GOAL);
    expect(text(page.el('a.by-goal')!)).toBe('Calories Set by your goal in Plan');
  });

  it('opens the sheet from a row', () => {
    open();
    const sheet = spyOn(TestBed.inject(BottomSheetService), 'open').and.resolveTo({ role: 'cancel' });
    row('fibreG').click();
    expect(sheet).toHaveBeenCalledOnceWith(TargetSheetComponent, {
      label: 'Fibre target',
      props: { value: jasmine.objectContaining({ name: 'fibreG' }), target: fibre },
    });
  });

  it('turns one off, and on again with the amount it had', () => {
    open();
    flip('fibreG');
    const off = put('fibreG');
    expect(off.request.body).toEqual(NONE);
    off.flush({ ...fibre, ...NONE });
    fixture.detectChanges();
    expect(text(row('fibreG'))).toBe('Fibre No target');
    flip('fibreG');
    const on = put('fibreG');
    expect(on.request.body).toEqual({ kind: 'MIN', amount: 25 });
    on.flush(fibre);
    fixture.detectChanges();
    expect(text(row('fibreG'))).toBe('Fibre Reach at least 25 g');
  });

  it('asks for the amount before it turns on one without a default, and leaves it off without one', async () => {
    open();
    const sheet = spyOn(TestBed.inject(BottomSheetService), 'open').and.resolveTo({ role: 'cancel' });
    flip('sugarsG');
    expect(sheet.calls.mostRecent().args[1]!.props).toEqual({
      value: jasmine.objectContaining({ name: 'sugarsG' }),
      target: { ...sugars, kind: 'MIN' },
    });
    await fixture.whenStable();
    expect(toggle('sugarsG').checked).toBeFalse();
  });

  it('puts the switch back when it could not be saved, and says why', () => {
    open();
    flip('fibreG');
    put('fibreG').error(new ProgressEvent('offline'));
    fixture.detectChanges();
    expect(toggle('fibreG').checked).toBeTrue();
    expect(notice).toHaveBeenCalledOnceWith(saveError({ status: 0 } as never));
    expect(text(row('fibreG'))).toBe('Fibre Reach at least 25 g');
  });

  describe('Reset all targets', () => {
    const reset = async (chosen: string | null) => {
      open();
      spyOn(TestBed.inject(OverflowMenuService), 'open').and.resolveTo(chosen);
      page.click('.reset');
      await fixture.whenStable();
    };

    it('asks first, and then gives every nutrient its default', async () => {
      await reset('reset');
      http.expectOne({ method: 'DELETE', url: '/api/nutrient-targets' }).flush(null, NO_CONTENT);
      fixture.detectChanges();
      expect(text(row('fibreG'))).toBe('Fibre Reach at least 30 g');
    });

    it('changes nothing when it is cancelled', async () => {
      await reset(null);
      http.expectNone('/api/nutrient-targets');
    });
  });

  it('says why they could not be loaded, and tries again', () => {
    http.expectOne('/api/nutrient-targets').flush({}, SERVER_ERROR);
    goalRequests(http);
    fixture.detectChanges();
    expect(page.text('.load-error p')).toBe(loadError({ status: 500 } as never));
    page.click('.try-again');
    open();
    expect(page.el('.load-error')).toBeNull();
    expect(row('fibreG')).toBeTruthy();
  });
});
