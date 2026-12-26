import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { NavController, Platform } from '@ionic/angular';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { CheckIn, CheckInsService } from '../../core/check-ins.service';
import { DayGoal, GoalsService } from '../../core/goals.service';
import { loadError, saveError } from '../../core/save-error';
import { pageDriver } from '../../shared/page.testing';
import { NO_CONTENT, SERVER_ERROR, fakeGoal } from '../log/log.testing';
import { answerIntake, intakeDay } from '../nutrition/nutrition.testing';
import { answerGoals, setGoal } from '../plan/plan.testing';
import { TODAY, expectEstimates, expectLoad, fakeEstimates, trendsProviders, weighIn } from '../trends/trends.testing';
import { CheckInPage } from './check-in.page';
import { WEEK_START, fakeCheckIn } from './check-in.testing';

const URL = `/api/check-ins/${TODAY}`;

describe('CheckInPage', () => {
  let fixture: ComponentFixture<CheckInPage>;
  let page: ReturnType<typeof pageDriver>;
  let http: HttpTestingController;
  let navigateRoot: jasmine.Spy;
  let navigateBack: jasmine.Spy;

  const texts = (selector: string) =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll(selector)).map((el) =>
      el.textContent!.replace(/\s+/g, ' ').trim(),
    );
  const text = (selector: string) => texts(selector)[0];
  const answerCheckIn = (checkIn: CheckIn | null) => {
    http.expectOne({ method: 'GET', url: URL }).flush({ checkIn });
    fixture.detectChanges();
  };
  /** Everything the page asks for but the check-in itself */
  const answerRest = (today: DayGoal = fakeGoal()) => {
    expectLoad(http).answer([weighIn('2026-12-01', 70)]);
    // 2,500 kcal eight days ago and 10 more on each day since
    expectEstimates(http).answer(fakeEstimates(Array(9).fill('CONFIDENT')));
    answerGoals(http, [setGoal({ targetWeightKg: 70, speedKgPerWeek: 0.25 })], today);
    answerIntake(http, [
      intakeDay(WEEK_START, 2460),
      intakeDay('2026-12-15', 1120),
    ]);
    fixture.detectChanges();
  };
  const open = (checkIn: CheckIn | null = fakeCheckIn(), today?: DayGoal) => {
    answerCheckIn(checkIn);
    answerRest(today);
  };
  const toStep = (step: number) => {
    for (let at = 1; at < step; at++) page.click('.next');
  };
  const heading = () => text('.step h2');

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 11, 25, 7, 0));
    TestBed.configureTestingModule({ providers: trendsProviders });
    navigateRoot = spyOn(TestBed.inject(NavController), 'navigateRoot').and.resolveTo(true);
    navigateBack = spyOn(TestBed.inject(NavController), 'navigateBack').and.resolveTo(true);
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(CheckInPage);
    page = pageDriver(fixture);
    fixture.detectChanges();
  });

  afterEach(() => {
    clearStoredSession();
    jasmine.clock().uninstall();
    http.verify();
  });

  describe('step 1, the week', () => {
    it('has each day with its food, and how many count', () => {
      open(
        fakeCheckIn({
          days: [
            { date: '2026-12-14', state: 'LOGGED' },
            { date: '2026-12-15', state: 'PARTLY_LOGGED' },
            { date: '2026-12-16', state: 'EMPTY' },
          ],
        }),
      );
      expect(heading()).toBe('Your week');
      expect(text('.lead')).toContain('14 to 20 December.');
      expect(texts('.days .text')).toEqual(['Monday 2,460 kcal', 'Tuesday 1,120 kcal', 'Wednesday Nothing logged']);
      const states = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.mark'));
      expect(states.map((el) => el.getAttribute('aria-label'))).toEqual(['Logged', 'Partly logged', 'Empty']);
      expect(text('.count')).toBe('1 of 7 days count');
      // A day without food has nothing to mark
      const buttons = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.partly'));
      expect(buttons.map((el) => el.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
    });

    it('marks a day as partly logged, and goes by it once it is saved', () => {
      open();
      page.click('.partly');
      const req = http.expectOne({ method: 'PUT', url: `/api/days/${WEEK_START}/partly-logged` });
      expect(req.request.body).toEqual({ partlyLogged: true });
      expect((page.el('.partly') as HTMLButtonElement).disabled).toBeTrue();
      expect(page.el<HTMLIonButtonElement>('.next')!.disabled).toBeTrue();
      req.flush({ date: WEEK_START, partlyLogged: true });
      const { days } = fakeCheckIn();
      answerCheckIn(fakeCheckIn({ days: [{ ...days[0], state: 'PARTLY_LOGGED' }, ...days.slice(1)] }));
      // What the averages and the estimate are now
      answerIntake(http, []);
      expectLoad(http).answer([weighIn('2026-12-01', 70)]);
      expectEstimates(http).answer(fakeEstimates(['CONFIDENT']));
      fixture.detectChanges();
      expect(text('.count')).toBe('6 of 7 days count');
      expect(page.el('.partly')!.getAttribute('aria-pressed')).toBe('true');
      expect(page.el<HTMLIonButtonElement>('.next')!.disabled).toBeFalse();
    });

    it('says why the mark of an import stays', () => {
      const { days } = fakeCheckIn();
      const marked = fakeCheckIn({ days: [{ ...days[0], state: 'PARTLY_LOGGED' }, ...days.slice(1)] });
      open(marked);
      page.click('.partly');
      const req = http.expectOne({ method: 'PUT', url: `/api/days/${WEEK_START}/partly-logged` });
      expect(req.request.body).toEqual({ partlyLogged: false });
      req.flush({ date: WEEK_START, partlyLogged: true });
      answerCheckIn(marked);
      http.match(() => true);
      expect(text('.field-error')).toContain('came with your import');
    });

    it('says when a mark could not be saved, and leaves the day as it was', () => {
      open();
      page.click('.partly');
      http
        .expectOne({ method: 'PUT', url: `/api/days/${WEEK_START}/partly-logged` })
        .error(new ProgressEvent('offline'));
      fixture.detectChanges();
      expect(text('.field-error')).toBe(saveError({ status: 0 } as never));
      expect(page.el('.partly')!.getAttribute('aria-pressed')).toBe('false');
      expect(text('.count')).toBe('7 of 7 days count');
    });
  });

  describe('step 2, the progress', () => {
    const progress = (change: Partial<CheckIn['progress']>) =>
      fakeCheckIn({ progress: { ...fakeCheckIn().progress, ...change } });

    it('has the trend against the plan, the intake against the target, and the expenditure', () => {
      open();
      toStep(2);
      expect(heading()).toBe('Progress');
      expect(texts('.figure')).toEqual(['−0.2 kg this week', '2,390 kcal of 2,400', '2,640 kcal']);
      expect(texts('.note')).toEqual([
        'You planned −0.25 kg. A small difference like this is normal.',
        '10 kcal under your target.',
        'You burn 130 kcal more than a week ago, when it was 2,510.',
      ]);
      expect(page.el('.planned')!.style.width).toBe('80%');
      expect(page.el('.actual')!.style.width).toBe('64%');
    });

    it('has no bar for a change the other way, and counts from the first goal', () => {
      open(progress({ trendChangeKg: 0.4, from: '2026-12-16' }));
      toStep(2);
      expect(texts('.figure')[0]).toBe('+0.4 kg since Wednesday');
      expect(page.el('.actual')!.style.width).toBe('0%');
      expect(texts('.note')[1]).toContain('From 5 days.');
    });

    it('says what is not known instead of 0', () => {
      open(progress({ trendChangeKg: null, averageIntakeKcal: null, expenditure: null }));
      toStep(2);
      expect(texts('.figure')).toEqual(['– kg this week', '– kcal of 2,400', '– kcal']);
      expect(page.el('.bars')).toBeNull();
      expect(page.el('app-target-bar')).toBeNull();
    });

    it('names the state of an estimate that is not confident', () => {
      open(progress({ expenditure: { estimateKcal: 2640, state: 'ON_PAUSE' } }));
      toStep(2);
      expect(texts('.figure')[2]).toBe('2,640 kcal On pause');
      expect(texts('.expenditure .note')).toEqual([
        'Too little was logged this week. The figure stays as it is until you log again.',
      ]);
    });
  });

  describe('step 3, the targets', () => {
    it('has the new ones beside the old ones, and accepts them as they are shown', () => {
      open();
      toStep(3);
      expect(heading()).toBe('New targets');
      expect(text('.lead')).toBe('25 kcal less a day keeps you losing 0.25 kg a week.');
      expect(texts('tr')).toEqual([
        'A day Now New',
        'Calories 2,400 2,375',
        'Protein, g 175 175',
        'Fat, g 65 65',
        'Carbs, g 280 275',
      ]);
      page.click('.accept');
      const req = http.expectOne({ method: 'POST', url: `${URL}/accept` });
      expect(req.request.body).toEqual({ weekStartsOn: WEEK_START, kind: 'LOSE', kcal: 2375, warningLines: [] });
      page.click('.accept');
      const { goal } = fakeGoal();
      const accepted = { goal, targets: { startsOn: TODAY, kcal: 2375, proteinG: 175, fatG: 65, carbsG: 275 } };
      req.flush(accepted);
      answerGoals(http, [setGoal()], accepted);
      expect(TestBed.inject(GoalsService).on(TODAY)!.targets!.kcal).toBe(2375);
      expect(TestBed.inject(CheckInsService).waiting()).toBeNull();
      // Until it has gone the page stays as it was answered
      fixture.detectChanges();
      expect(texts('tr')[1]).toBe('Calories 2,400 2,375');
      expect(navigateBack).toHaveBeenCalledOnceWith('/dashboard');
    });

    it('keeps the current ones', () => {
      open();
      toStep(3);
      expect(text('.keep')).toBe('Keep current targets');
      page.click('.keep');
      const req = http.expectOne({ method: 'POST', url: `${URL}/decline` });
      expect(req.request.body).toEqual({ weekStartsOn: WEEK_START });
      req.flush(null, NO_CONTENT);
      expect(TestBed.inject(CheckInsService).waiting()).toBeNull();
      expect(navigateBack).toHaveBeenCalledOnceWith('/dashboard');
    });

    it('says so when nothing changes, with one button', () => {
      const { kcal, proteinG, fatG, carbsG } = fakeGoal().targets!;
      open(fakeCheckIn({ suggestion: { kind: 'LOSE', targets: { kcal, proteinG, fatG, carbsG }, warnings: [] } }));
      toStep(3);
      expect(heading()).toBe('Your targets still fit');
      expect(texts('ion-footer ion-button')).toEqual(['Done']);
      page.click('.accept');
      http.expectOne({ method: 'POST', url: `${URL}/accept` });
    });

    it('shows the lines that a suggestion crosses, and accepts them with it', () => {
      const { suggestion } = fakeCheckIn();
      const warnings = [{ line: 'LOW_CALORIES' as const, message: 'This target is under 1,200 kcal a day' }];
      open(fakeCheckIn({ suggestion: { ...suggestion!, warnings } }));
      toStep(3);
      expect(text('app-notice-box')).toBe('This target is under 1,200 kcal a day.');
      page.click('.accept');
      const { body } = http.expectOne({ method: 'POST', url: `${URL}/accept` }).request;
      expect(body.warningLines).toEqual(['LOW_CALORIES']);
    });

    it('suggests nothing after a week with too few days, and is done by closing it', () => {
      open(
        fakeCheckIn({
          usableDays: 3,
          suggestion: null,
          noSuggestion: [{ reason: 'FEW_USABLE_DAYS', message: 'A suggestion needs at least 4 usable days' }],
        }),
      );
      toStep(3);
      expect(heading()).toBe('Only 3 days of this week can be counted');
      expect(texts('.current p')).toEqual(['2,400 kcal', 'Protein 175 g Fat 65 g Carbs 280 g']);
      expect(texts('ion-footer ion-button')).toEqual(['Done']);
      page.click('.finish');
      http.expectOne({ method: 'POST', url: `${URL}/decline` }).flush(null, NO_CONTENT);
      expect(navigateBack).toHaveBeenCalledOnceWith('/dashboard');
    });

    describe('at the target weight', () => {
      const reached = () =>
        fakeCheckIn({
          suggestion: {
            kind: 'MAINTAIN',
            targets: { kcal: 2650, proteinG: 170, fatG: 75, carbsG: 325 },
            warnings: [],
          },
        });

      it('offers to maintain it, within a range', () => {
        open(reached());
        toStep(3);
        expect(heading()).toBe('You reached 70.0 kg');
        expect(text('.lead')).toBe(
          'Your trend weight is at your target, up 0.2 kg since December. Next, you can hold it between 69.3 and 70.7 kg.',
        );
        expect(texts('tr').slice(0, 2)).toEqual(['A day Now Maintain', 'Calories 2,400 2,525–2,775']);
        expect(texts('ion-footer ion-button')).toEqual(['Maintain my weight', 'Choose another goal']);
        page.click('.accept');
        const { body } = http.expectOne({ method: 'POST', url: `${URL}/accept` }).request;
        expect(body).toEqual({ weekStartsOn: WEEK_START, kind: 'MAINTAIN', kcal: 2650, warningLines: [] });
      });

      it('or to choose another goal, which ends the check-in', () => {
        open(reached());
        toStep(3);
        page.click('.keep');
        http.expectOne({ method: 'POST', url: `${URL}/decline` }).flush(null, NO_CONTENT);
        expect(navigateRoot).toHaveBeenCalledOnceWith('/plan/new-goal');
        expect(navigateBack).not.toHaveBeenCalled();
      });
    });

    it('shows it again when it has changed since', () => {
      open();
      toStep(3);
      page.click('.accept');
      http
        .expectOne({ method: 'POST', url: `${URL}/accept` })
        .flush({ message: 'The suggestion has changed' }, { status: 409, statusText: 'Conflict' });
      const { suggestion } = fakeCheckIn();
      open(fakeCheckIn({ suggestion: { ...suggestion!, targets: { ...suggestion!.targets, kcal: 2350 } } }));
      expect(text('.field-error')).toContain('Something changed');
      expect(texts('tr')[1]).toBe('Calories 2,400 2,350');
      expect(navigateBack).not.toHaveBeenCalled();
    });

    it('says why an answer could not be saved, and can send it again', () => {
      open();
      toStep(3);
      page.click('.accept');
      http.expectOne({ method: 'POST', url: `${URL}/accept` }).error(new ProgressEvent('offline'));
      fixture.detectChanges();
      expect(text('.field-error')).toBe(saveError({ status: 0 } as never));
      page.click('.accept');
      http.expectOne({ method: 'POST', url: `${URL}/accept` });
    });
  });

  it('goes back a step with its own button and with the phone’s', () => {
    const listen = spyOn(TestBed.inject(Platform).backButton, 'subscribeWithPriority').and.callThrough();
    open();
    expect(page.el('ion-back-button')).toBeTruthy();
    expect(listen).not.toHaveBeenCalled();
    toStep(3);
    expect(page.el('ion-back-button')).toBeNull();
    page.click('.previous');
    expect(heading()).toBe('Progress');
    const [priority, back] = listen.calls.mostRecent().args;
    expect(priority).toBe(2);
    void back(() => undefined);
    fixture.detectChanges();
    expect(heading()).toBe('Your week');
  });

  it('says when none waits, and when the next one comes', () => {
    open(null);
    expect(text('.none-waits')).toContain('No check-in is waiting');
    expect(text('.none-waits')).toContain('Monday 28 December');
    expect(page.el('ion-footer')).toBeNull();
  });

  it('says why it could not be loaded, and tries again', () => {
    http.expectOne({ method: 'GET', url: URL }).flush({}, SERVER_ERROR);
    answerRest();
    expect(text('.load-error p')).toBe(loadError({ status: 500 } as never));
    page.click('.try-again');
    open();
    expect(heading()).toBe('Your week');
  });

  it('is left when someone else signs in', () => {
    open();
    TestBed.inject(AuthService).setSession(fakeToken({ id: 'u2', email: 'sam@example.com' }), 'r2');
    fixture.detectChanges();
    expect(navigateRoot).toHaveBeenCalledOnceWith('/dashboard');
    // What it shows is loaded for them by themselves
    http.match(() => true);
  });
});
