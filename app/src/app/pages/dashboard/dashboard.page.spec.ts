import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { NavController } from '@ionic/angular';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { CheckIn } from '../../core/check-ins.service';
import { SavedGroup } from '../../core/dashboard.service';
import { SetGoal } from '../../core/goals.service';
import { IntakeDay, Nutrition } from '../../core/nutrition.service';
import { loadError } from '../../core/save-error';
import { WeighIn } from '../../core/weigh-ins.service';
import { fakeCheckIn } from '../check-in/check-in.testing';
import { pageDriver } from '../../shared/page.testing';
import { FullModalService } from '../../shared/ui/full-modal.service';
import { SERVER_ERROR } from '../log/log.testing';
import { answerGoals, setGoal } from '../plan/plan.testing';
import { answerIntake, answerTargets, nutritionOf } from '../nutrition/nutrition.testing';
import { TODAY, expectEstimates, expectLoad, fakeEstimates, trendsProviders, weighIn } from '../trends/trends.testing';
import { WeighInActionsService } from '../trends/weigh-in-actions.service';
import { LogOpenerService } from '../log/log-opener.service';
import { DashboardEditorComponent } from './dashboard-editor.component';
import { DashboardPage } from './dashboard.page';

interface Answers {
  weighIns?: WeighIn[];
  goals?: SetGoal[];
  intake?: IntakeDay[];
  nutrition?: Nutrition;
  groups?: SavedGroup[] | null;
  checkIn?: CheckIn | null;
}

describe('DashboardPage', () => {
  let fixture: ComponentFixture<DashboardPage>;
  let page: ReturnType<typeof pageDriver>;
  let http: HttpTestingController;
  let navigateRoot: jasmine.Spy;

  const texts = (selector: string) =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll(selector)).map((el) =>
      el.textContent!.replace(/\s+/g, ' ').trim(),
    );
  const enter = () => {
    fixture.componentInstance.ionViewWillEnter();
    fixture.detectChanges();
  };
  const answer = ({ weighIns = [], goals = [], intake = [], nutrition, groups = null, checkIn = null }: Answers = {}) => {
    expectLoad(http).answer(weighIns);
    expectEstimates(http).answer(
      weighIns.length ? fakeEstimates(['CONFIDENT']) : [],
      weighIns.length ? null : 'WEIGH_IN',
    );
    answerGoals(http, goals);
    answerIntake(http, intake, nutrition);
    answerTargets(http);
    http.expectOne({ method: 'GET', url: '/api/dashboard' }).flush({ groups });
    http.expectOne({ method: 'GET', url: `/api/check-ins/${TODAY}` }).flush({ checkIn });
    fixture.detectChanges();
  };
  const open = (answers?: Answers) => {
    enter();
    answer(answers);
  };

  beforeEach(() => {
    jasmine.clock().install();
    // A Friday
    jasmine.clock().mockDate(new Date(2026, 11, 25, 7, 0));
    TestBed.configureTestingModule({ providers: trendsProviders });
    navigateRoot = spyOn(TestBed.inject(NavController), 'navigateRoot').and.resolveTo(true);
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(DashboardPage);
    page = pageDriver(fixture);
    fixture.detectChanges();
  });

  afterEach(() => {
    clearStoredSession();
    jasmine.clock().uninstall();
    http.verify();
  });

  it('has the cards of the design, in its groups', () => {
    open();
    expect(texts('.card-group h2')).toEqual(['Insights', 'Habits', 'Nutrition', 'Body']);
    expect(texts('.card-title')).toEqual([
      'Expenditure',
      'Weight trend',
      'Energy balance',
      'Goal progress',
      'Weigh-ins',
      'Food logging',
      'Macros',
      'Calories',
      'Protein',
      'Fat',
      'Carbs',
      'Fibre',
      'Scale weight',
    ]);
    expect(page.el('a[href="/nutrition"]')).toBeTruthy();
  });

  it("has them in the user's own order, without a group that has none", () => {
    open({ groups: [{ id: 'body', cards: ['scale-weight', 'ironMg'] }, { id: 'habits', cards: [] }] });
    expect(texts('.card-group h2')).toEqual(['Body']);
    expect(texts('.card-title')).toEqual(['Scale weight', 'Iron']);
  });

  it('opens the page of each card, which a screen reader hears with its figure', () => {
    open({ weighIns: [weighIn(TODAY, 71)] });
    const links = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('a.open'));
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/charts/expenditure',
      '/charts/weight-trend',
      '/charts/energy-balance',
      '/plan',
      '/habits/weigh-ins',
      '/habits/food-logging',
      '/charts/macros',
      '/nutrition/kcal',
      '/nutrition/proteinG',
      '/nutrition/fatG',
      '/nutrition/carbsG',
      '/nutrition/fibreG',
      '/charts/scale-weight',
    ]);
    expect(links[0].getAttribute('aria-label')).toBe('Expenditure, Last 7 days: 2,500 kcal');
    expect(links[6].getAttribute('aria-label')).toBe('Macros, Last 7 days: No data yet');
  });

  describe('the card for today', () => {
    it('offers what is not done yet', () => {
      const add = spyOn(TestBed.inject(WeighInActionsService), 'add').and.resolveTo();
      open();
      expect(texts('.today .row')).toEqual([
        'Log weight Not logged today',
        'Log food Nothing logged today',
        'Weekly check-in Set a goal to start',
      ]);
      page.click('.today .weight');
      expect(add).toHaveBeenCalledTimes(1);
      page.click('.today .food');
      expect(navigateRoot).toHaveBeenCalledOnceWith('/log', { animated: false });
      expect(TestBed.inject(LogOpenerService).take()).toEqual({ addFood: true });
    });

    it('shows what is done, and the days to the next check-in', () => {
      const edit = spyOn(TestBed.inject(WeighInActionsService), 'edit').and.resolveTo();
      const today = weighIn(TODAY, 71.2);
      open({ weighIns: [today], goals: [setGoal()], nutrition: nutritionOf(3, { kcal: 1234 }) });
      expect(texts('.today .row')).toEqual([
        'Weight logged 71.2 kg today',
        'Food logged 1,234 of 2,400 kcal',
        'Next check-in Monday 28 December 3 days left',
      ]);
      page.click('.today .weight');
      expect(edit).toHaveBeenCalledOnceWith(today);
      page.click('.today .food');
      expect(TestBed.inject(LogOpenerService).take()).toEqual({ addFood: false });
    });
  });

  it('opens the window to edit the cards, once', () => {
    const openModal = spyOn(TestBed.inject(FullModalService), 'open').and.returnValue(new Promise(() => undefined));
    enter();
    expect(page.el<HTMLButtonElement>('.edit')!.disabled).toBeTrue();
    answer();
    page.click('.edit');
    page.click('.edit');
    expect(openModal).toHaveBeenCalledTimes(1);
    expect(openModal.calls.mostRecent().args[0]).toBe(DashboardEditorComponent);
  });

  it('says what could not be loaded, keeps the rest, and offers to try again', () => {
    enter();
    expectLoad(http).answer([]);
    expectEstimates(http).answer([], 'WEIGH_IN');
    answerGoals(http, []);
    http.expectOne('/api/nutrition/days?to=' + TODAY).flush({}, SERVER_ERROR);
    http.expectOne(`/api/nutrition?from=${TODAY}&to=${TODAY}`);
    answerTargets(http);
    http.expectOne('/api/dashboard').flush({ groups: null });
    http.expectOne(`/api/check-ins/${TODAY}`).flush({ checkIn: null });
    fixture.detectChanges();
    expect(page.text('.load-error')).toContain(loadError({ status: 500 } as never));
    expect(texts('.card-title').length).toBe(13);
    page.click('.try-again');
    answer();
    expect(page.el('.load-error')).toBeNull();
  });

  it('opens to be edited from More, once its cards are filled', async () => {
    const modal = spyOn(TestBed.inject(FullModalService), 'open').and.resolveTo({ role: 'cancel' });
    const router = TestBed.inject(Router);
    router.resetConfig([{ path: 'dashboard', children: [] }, { path: 'more', children: [] }]);
    await router.navigateByUrl('/dashboard');
    enter();
    expect(modal).not.toHaveBeenCalled();
    await router.navigateByUrl('/more');
    await router.navigateByUrl('/dashboard', { state: { edit: true } });
    fixture.detectChanges();
    expect(modal).not.toHaveBeenCalled();
    answer();
    expect(modal).toHaveBeenCalledOnceWith(DashboardEditorComponent, jasmine.objectContaining({ label: 'Edit Dashboard' }));
  });

  it('starts the check-in that waits, in place of the days to the next one', () => {
    open({ goals: [setGoal()] });
    expect(page.text('app-today-card')).toContain('Next check-in');
    enter();
    answer({ goals: [setGoal()], checkIn: fakeCheckIn() });
    expect(page.text('app-today-card')).toContain('Check-in ready');
    expect(page.text('app-today-card')).toContain('Your week, 14–20 December');
    expect(page.text('app-today-card')).not.toContain('Next check-in');
    const navigate = spyOn(TestBed.inject(Router), 'navigateByUrl').and.resolveTo(true);
    page.click('.start-check-in');
    expect(String(navigate.calls.mostRecent().args[0])).toBe('/check-in');
  });

  it('shows nothing of it to someone else who signs in', () => {
    open({ weighIns: [weighIn(TODAY, 71)] });
    TestBed.inject(AuthService).setSession(fakeToken({ id: 'u2', email: 'other@example.com' }), 'r2');
    fixture.detectChanges();
    expect(page.el('.card-group')).toBeNull();
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('71');
    http.match(() => true);
  });
});
