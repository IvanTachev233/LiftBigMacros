import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { ActivatedRoute } from '@angular/router';
import { NavController, Platform } from '@ionic/angular';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { BODY_DATA, expectBodyData } from '../../core/body-data.testing';
import { SetGoal } from '../../core/goals.service';
import { fakeGoal, SERVER_ERROR } from '../log/log.testing';
import { pageDriver } from '../../shared/page.testing';
import { expectEstimates, fakeEstimates } from '../trends/trends.testing';
import { WeighInActionsService } from '../trends/weigh-in-actions.service';
import { GoalSetupPage } from './goal-setup.page';
import { TODAY, answerGoals, answerWeights, planProviders, setGoal } from './plan.testing';

describe('GoalSetupPage', () => {
  let fixture: ComponentFixture<GoalSetupPage>;
  let page: ReturnType<typeof pageDriver>;
  let http: HttpTestingController;
  let goBack: jasmine.Spy;

  const all = (selector: string) =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(selector));
  const texts = (selector: string) => all(selector).map((el) => el.textContent!.replace(/\s+/g, ' ').trim());
  const detect = () => fixture.detectChanges();
  const nextIsOff = () => page.el<HTMLIonButtonElement>('.next')!.disabled;
  const next = () => page.click('.next');
  const choose = (selector: string, index: number) => {
    all(selector)[index].click();
    detect();
  };

  /** 70.0 kg and 2,500 kcal, of a woman */
  const answer = (goals: SetGoal[] = [], weightsFrom: string | null = TODAY) => {
    answerGoals(http, goals);
    answerWeights(http, weightsFrom);
    expectEstimates(http).answer(weightsFrom ? fakeEstimates(['CONFIDENT']) : []);
    http.match('/api/users/me/body-data').forEach((req) => req.flush(BODY_DATA));
    TestBed.tick();
    detect();
  };
  const create = (edit = false) => {
    TestBed.configureTestingModule({
      providers: [...planProviders, { provide: ActivatedRoute, useValue: { snapshot: { data: { edit } } } }],
    });
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    http = TestBed.inject(HttpTestingController);
    goBack = spyOn(TestBed.inject(NavController), 'navigateBack').and.resolveTo(true);
    fixture = TestBed.createComponent(GoalSetupPage);
    page = pageDriver(fixture);
    detect();
  };
  const start = (kind: number, goals: SetGoal[] = [], edit = false) => {
    create(edit);
    answer(goals);
    choose('.kind', kind);
    next();
  };

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 11, 25, 7, 0));
  });

  afterEach(() => {
    clearStoredSession();
    jasmine.clock().uninstall();
    http.verify();
  });

  it('goes through the four steps and saves only at the end', () => {
    create();
    answer();
    expect(page.text('ion-title')).toBe('New goal');
    expect(page.el('.step')!.getAttribute('aria-label')).toBe('Step 1 of 4');
    expect(nextIsOff()).toBeTrue();
    choose('.kind', 0);
    expect(all('.kind').map((el) => el.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false']);
    next();

    expect(page.el('.step')!.getAttribute('aria-label')).toBe('Step 2 of 4');
    expect(texts('.live-card')).toEqual(['2,225 kcal Calories a day', '19 Feb 2027 Estimated end']);
    expect(page.field('target')!.value).toBe('68.0');
    expect(page.text('.target-note')).toBe('2.0 kg to lose');
    next();

    expect(nextIsOff()).toBeTrue();
    choose('.split .row-button', 1);
    // 2.4 x 70 = 168; 25% of 2,225 = 61.8 g; (2,225 - 680 - 540) / 4 = 251
    expect(texts('.split.chosen .with-unit')).toEqual(['Protein 170 g', 'Fat 60 g', 'Carbs 250 g']);
    next();

    expect(texts('.summary h3')).toEqual(['Lose weight', 'Speed', 'Daily calories', 'Macros', 'Estimated end']);
    expect(texts('.summary .with-unit')).toEqual([
      '70.0 → 68.0 kg',
      '0.25 kg a week',
      '2,225 kcal',
      'P 170 F 60 C 250 g',
      '19 Feb 2027',
    ]);
    expect(texts('.summary p')[2]).toContain('About 275 kcal under what you burn now.');
    expect(page.text('.estimates')).toBe('These figures are estimates and not medical advice.');
    page.click('.set-goal');
    page.click('.set-goal');
    const put = http.expectOne({ method: 'PUT', url: `/api/goals/${TODAY}` });
    expect(put.request.body).toEqual({
      kind: 'LOSE',
      targetWeightKg: 68,
      speedKgPerWeek: 0.25,
      macroStyle: 'HIGH_PROTEIN',
      proteinGPerKg: null,
      fatPercent: null,
      edited: false,
    });
    expect(page.el('.step')!.hasAttribute('inert')).toBeTrue();
    put.flush(fakeGoal());
    expect(goBack).not.toHaveBeenCalled();
    answerGoals(http, [setGoal()]);
    expect(goBack).toHaveBeenCalledOnceWith('/plan');
  });

  it('stays with everything chosen when saving fails, and can try again', () => {
    start(1);
    next();
    choose('.split .row-button', 0);
    next();
    page.click('.set-goal');
    http.expectOne({ method: 'PUT', url: `/api/goals/${TODAY}` }).flush(null, SERVER_ERROR);
    detect();
    expect(page.text('.field-error')).toBe('Something went wrong. Please try again.');
    expect(page.el('.step')!.hasAttribute('inert')).toBeFalse();
    expect(goBack).not.toHaveBeenCalled();
    page.click('.set-goal');
    http.expectOne({ method: 'PUT', url: `/api/goals/${TODAY}` });
  });

  it("goes a step back with its own button and with Android's, and keeps what was chosen", () => {
    create();
    const unsubscribe = jasmine.createSpy('unsubscribe');
    const listen = spyOn(TestBed.inject(Platform).backButton, 'subscribeWithPriority').and.returnValue({
      unsubscribe,
    } as never);
    answer();
    expect(listen).not.toHaveBeenCalled();
    choose('.kind', 0);
    next();
    expect(listen).toHaveBeenCalledTimes(1);
    page.fill({ target: '66.5' });
    next();
    expect(page.text('h2')).toContain('macros');
    page.click('.previous');
    expect(page.field('target')!.value).toBe('66.5');
    const [priority, back] = listen.calls.mostRecent().args;
    // Above the app's own (1), below that of open sheets (100)
    expect(priority).toBe(2);
    unsubscribe.calls.reset();
    void back(() => undefined);
    detect();
    expect(page.el('.step')!.getAttribute('aria-label')).toBe('Step 1 of 4');
    expect(page.el('.kind')!.getAttribute('aria-checked')).toBe('true');
    expect(page.el('.previous')).toBeNull();
    // The router's again
    expect(unsubscribe).toHaveBeenCalled();
    expect(listen).toHaveBeenCalledTimes(1);
  });

  it('steps the target by half a kilogram, and quicker while the button is held', () => {
    start(0);
    const press = (type: string, target: EventTarget = page.el('.more')!) => {
      target.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0 }));
      detect();
    };
    const value = () => page.field('target')!.value;
    press('pointerdown', page.el('.less')!);
    press('pointerup', window);
    expect(value()).toBe('67.5');
    press('pointerdown');
    expect(value()).toBe('68.0');
    jasmine.clock().tick(450);
    detect();
    expect(value()).toBe('68.5');
    jasmine.clock().tick(130 * 2);
    detect();
    expect(value()).toBe('69.5');
    press('pointerup', window);
    jasmine.clock().tick(2000);
    detect();
    expect(value()).toBe('69.5');
    // From a keyboard, which sends no pointer events
    page.el('.more')!.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));
    detect();
    expect(value()).toBe('70.0');
    expect(page.text('app-notice-box')).toContain('choose a target below your trend weight, 70.0 kg');
    expect(nextIsOff()).toBeTrue();
  });

  it('moves the calories, the end and all fields with the slider and with each field', () => {
    start(0);
    const speeds = () =>
      page
        .inputs()
        .slice(1)
        .map(({ value }) => value);
    expect(speeds()).toEqual(['0.25', '0.36', '1', '1.4']);
    const slider = page.el<HTMLInputElement>('input[type="range"]')!;
    slider.value = '0.5';
    slider.dispatchEvent(new Event('input'));
    detect();
    expect(speeds()).toEqual(['0.5', '0.71', '2', '2.9']);
    expect(texts('.live-card')[0]).toBe('1,950 kcal Calories a day');
    page.fill({ kgAMonth: '4' });
    expect(speeds()).toEqual(['1', '1.43', '4', '5.7']);
    expect(slider.value).toBe('1');
    expect(page.text('app-notice-box')).toContain('faster than 1% of your body weight');
    expect(nextIsOff()).toBeFalse();
    page.fill({ kgAWeek: '2.5' });
    expect(texts('.live-card')[0]).toBe('0 kcal Calories a day');
    expect(page.text('app-notice-box')).toContain('Choose a slower speed.');
    expect(nextIsOff()).toBeTrue();
    page.fill({ kgAWeek: '' });
    expect(texts('.live-card')).toEqual(['– kcal Calories a day', '– Estimated end']);
    expect(page.text('.field-error')).toContain('Enter a speed');
    expect(nextIsOff()).toBeTrue();
  });

  it('names a crossed warning line once more above the button that accepts it', () => {
    start(0);
    page.fill({ kgAWeek: '0.8' });
    next();
    choose('.split .row-button', 0);
    next();
    expect(page.text('app-notice-box')).toContain('faster than 1% of your body weight');
    expect(page.text('app-notice-box')).toContain('more than 25% below what you burn now');
    expect(page.el<HTMLIonButtonElement>('.set-goal')!.disabled).toBeFalse();
  });

  it('asks for no speed to maintain, and shows ranges', () => {
    start(1);
    expect(texts('.live-card')).toEqual(['2,375–2,625 kcal Calories a day']);
    expect(page.el('input[type="range"]')).toBeNull();
    expect(page.text('.target-note')).toBe('Same as your trend weight');
    page.fill({ target: '69.5' });
    expect(page.text('.target-note')).toBe('0.5 kg below your trend weight');
    expect(page.text('.how p')).toContain('68.8–70.2 kg');
    next();
    choose('.split .row-button', 0);
    next();
    expect(texts('.summary h3')).toEqual(['Maintain weight', 'Range', 'Daily calories', 'Macros']);
    expect(texts('.summary .with-unit')[0]).toBe('69.5 kg');
  });

  it('takes a split of your own, if it leaves carbs', () => {
    start(1);
    next();
    expect(page.field('protein')).toBeNull();
    choose('.split .row-button', 3);
    expect(nextIsOff()).toBeFalse();
    page.fill({ protein: '5', fat: '60' });
    expect(page.text('app-notice-box')).toContain('no calories for carbs');
    expect(nextIsOff()).toBeTrue();
    page.fill({ protein: '1.8', fat: '35' });
    expect(page.el('app-notice-box')).toBeNull();
    next();
    page.click('.set-goal');
    const { body } = http.expectOne({
      method: 'PUT',
      url: `/api/goals/${TODAY}`,
    }).request;
    expect([body.macroStyle, body.proteinGPerKg, body.fatPercent]).toEqual(['CUSTOM', 1.8, 35]);
  });

  describe('editing', () => {
    // The trend starts on 1 December at 70 kg, which is 70.24 today
    const goal = setGoal();
    const open = () => {
      create(true);
      answer([goal], '2026-12-01');
    };
    const toEnd = () => {
      next();
      next();
      next();
    };

    it('opens with the goal as it is, and keeps its start', () => {
      open();
      expect(page.text('ion-title')).toBe('Edit goal');
      expect(page.el('.kind')!.getAttribute('aria-checked')).toBe('true');
      toEnd();
      expect(texts('.summary .with-unit')[0]).toBe('70.0 → 65.0 kg');
      expect(page.text('.estimates')).not.toContain('Goal history');
      page.click('.set-goal');
      expect(http.expectOne({ method: 'PUT', url: `/api/goals/${TODAY}` }).request.body.edited).toBeTrue();
    });

    it('says that a goal of another kind is a new one', () => {
      open();
      choose('.kind', 2);
      toEnd();
      expect(texts('.summary .with-unit')[0]).toBe('70.2 → 72.5 kg');
      expect(page.text('.estimates')).toContain('Your current goal moves to Goal history.');
    });
  });

  it('says that a new goal ends the current one', () => {
    start(1, [setGoal()]);
    next();
    choose('.split .row-button', 0);
    next();
    expect(page.text('.estimates')).toContain('Your current goal moves to Goal history.');
  });

  it('asks for a weigh-in first when there is none, and goes on once it is there', () => {
    create();
    const add = spyOn(TestBed.inject(WeighInActionsService), 'add');
    answer([], null);
    expect(page.text('.empty-state h2')).toBe('First, your weight');
    expect(page.el('.next')).toBeNull();
    page.click('.add-weigh-in');
    expect(add).toHaveBeenCalled();
    page.click('.add-weigh-in');
    expect(page.el('.kind')).toBeNull();
  });

  it('says that it could not be loaded, and tries again', () => {
    create();
    http.expectOne('/api/goals').flush(null, SERVER_ERROR);
    http.match(`/api/goals/${TODAY}`);
    answerWeights(http, TODAY);
    expectEstimates(http).answer(fakeEstimates(['CONFIDENT']));
    expectBodyData(http).flush(BODY_DATA);
    detect();
    expect(page.el('[role="alert"]')).not.toBeNull();
    page.click('.try-again');
    answer();
    expect(all('.kind').length).toBe(3);
  });
});
