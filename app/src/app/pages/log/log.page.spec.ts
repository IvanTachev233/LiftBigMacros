import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { Router } from '@angular/router';
import { ActionSheetController, ModalController, NavController } from '@ionic/angular';
import { Observable } from 'rxjs';
import { CheckIn } from '../../core/check-ins.service';
import { fakeCheckIn } from '../check-in/check-in.testing';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { FoodLogService, LogEntry } from '../../core/food-log.service';
import { loadError, saveError } from '../../core/save-error';
import { pageDriver } from '../../shared/page.testing';
import { BottomSheetService } from '../../shared/ui/bottom-sheet.service';
import { NoticeService } from '../../shared/ui/notice.service';
import { OverflowMenuService } from '../../shared/ui/overflow-menu.service';
import { WeighInActionsService } from '../trends/weigh-in-actions.service';
import { SoftDelete, UndoToastService } from '../../shared/ui/undo-toast.service';
import { AddFlowComponent } from './add-flow.component';
import { DateSheetComponent } from './date-sheet.component';
import { FoodWindowComponent } from './food-window.component';
import { LogPage } from './log.page';
import {
  fakeDay,
  fakeEntry,
  fakeGoal,
  fakeQuickAdd,
  fakeRecipeEntry,
  goalRequests,
  logProviders,
  NO_CONTENT,
  NO_GOAL,
  SERVER_ERROR,
} from './log.testing';

@Component({ template: '' })
class OtherPage {}

describe('LogPage', () => {
  let fixture: ComponentFixture<LogPage>;
  let page: ReturnType<typeof pageDriver>;
  let http: HttpTestingController;
  let openSheet: jasmine.Spy;
  let openMenu: jasmine.Spy;
  let softDelete: jasmine.Spy;
  let createModal: jasmine.Spy;
  let error: jasmine.Spy;

  const TODAY = '2026-12-25';
  const dayUrl = (date = TODAY) => `/api/days/${date}`;
  const oats = fakeEntry();
  const toast = fakeEntry({
    id: 'e2',
    name: 'Toast',
    grams: 60,
    serving: { name: 'slice', grams: 30, count: 2 },
    kcal: 150,
    proteinG: 5,
    fatG: 2,
    carbsG: 28,
  });
  const all = (selector: string) =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(selector));
  const texts = (selector: string) => all(selector).map((el) => el.textContent!.replace(/\s+/g, ' ').trim());
  const title = () => page.text('app-large-title ion-title');
  const names = () => texts('.entry-name');

  /** Ionic says so when the page is opened or come back to */
  const enter = () => {
    (fixture.componentInstance as { ionViewWillEnter?: () => void }).ionViewWillEnter?.();
    fixture.detectChanges();
  };
  const answer = (day = fakeDay()) => {
    http.expectOne(dayUrl(day.date)).flush(day);
    fixture.detectChanges();
  };
  const open = (...entries: LogEntry[]) => {
    enter();
    answer(fakeDay(entries));
  };
  /** Lets what was awaited go on; timers stand still, as the clock is mocked */
  const tick = async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
    fixture.detectChanges();
  };

  beforeEach(() => {
    jasmine.clock().install();
    TestBed.configureTestingModule({ providers: logProviders });
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    http = TestBed.inject(HttpTestingController);
    openSheet = spyOn(TestBed.inject(BottomSheetService), 'open').and.resolveTo({ role: 'cancel' });
    openMenu = spyOn(TestBed.inject(OverflowMenuService), 'open').and.resolveTo(null);
    softDelete = spyOn(TestBed.inject(UndoToastService), 'softDelete').and.resolveTo('deleted');
    error = spyOn(TestBed.inject(NoticeService), 'error').and.resolveTo();
    setNow(2026, 11, 25, 23, 50);
    fixture = TestBed.createComponent(LogPage);
    page = pageDriver(fixture);
    createModal = spyOn(TestBed.inject(ModalController), 'create').and.resolveTo({
      present: async () => undefined,
      onDidDismiss: async () => ({ role: 'cancel' }),
    } as unknown as HTMLIonModalElement);
    fixture.detectChanges();
  });

  afterEach(() => {
    // Asked for with every day
    goalRequests(http);
    http.verify();
    clearStoredSession();
    jasmine.clock().uninstall();
  });

  const setNow = (...time: [number, number, number, number, number]) => jasmine.clock().mockDate(new Date(...time));

  it('opens the nutrition of the shown day from the totals', () => {
    open(oats);
    const link = page.el('a.to-nutrition')!;
    expect(link.getAttribute('href')).toBe(`/nutrition?date=${TODAY}`);
    // A name of its own would keep the totals from a screen reader
    expect(link.getAttribute('aria-label')).toBeNull();
  });

  describe('the check-in', () => {
    const checkInUrl = `/api/check-ins/${TODAY}`;
    const answerCheckIn = (checkIn: CheckIn | null) => {
      http.expectOne(checkInUrl).flush({ checkIn });
      fixture.detectChanges();
    };

    it('is there to start on today only, and is asked for once', () => {
      open();
      expect(page.el('.check-in')).toBeNull();
      answerCheckIn(fakeCheckIn());
      expect(page.text('.check-in')).toContain('Check-in ready');
      expect(page.el('.check-in')!.getAttribute('href')).toBe('/check-in');
      open();
      http.expectNone(checkInUrl);
      expect(page.el('.check-in')).toBeTruthy();
      page.click('.week-day:not(.selected)');
      expect(page.el('.check-in')).toBeNull();
      http.match(() => true);
    });

    it('is not there without one, nor when it could not be loaded, which is asked again', () => {
      open();
      http.expectOne(checkInUrl).flush({}, SERVER_ERROR);
      open();
      answerCheckIn(null);
      expect(page.el('.check-in')).toBeNull();
      expect(error).not.toHaveBeenCalled();
    });
  });

  describe('the day', () => {
    // In a time zone behind UTC it is already tomorrow there
    it("opens on the device's today, late in the evening too", () => {
      open();
      expect(title()).toBe('Today');
      expect(page.text('.full-date')).toBe('Friday, 25 December 2026');
      expect(page.el('.week-day.selected')!.getAttribute('aria-label')).toBe('Friday 25, selected');
    });

    it('lists the entries by time, with their amount, calories and macros, and each time once', () => {
      open(
        oats,
        toast,
        fakeRecipeEntry({ time: '12:00' }),
        fakeRecipeEntry({ id: 'r2', time: '12:30', grams: 320, recipe: { servings: 4, cookedGrams: 1000, servingCount: null } }),
        fakeQuickAdd({ time: '20:00', proteinG: null, fatG: 0 }),
        fakeQuickAdd({ id: 'q2', time: '21:00', name: null }),
      );
      expect(texts('.time')).toEqual(['08:10', '12:00', '12:30', '20:00', '21:00']);
      expect(names()).toEqual(['Oats', 'Toast', 'Stew', 'Stew', 'Lunch out', 'Quick add']);
      expect(texts('.entry-amount')).toEqual(['150 g', '2 × slice (60 g)', '1.5 servings', '320 g', 'Quick add']);
      expect(texts('.entry-kcal').slice(0, 2)).toEqual(['555 kcal', '150 kcal']);
      expect(texts('.macros-shown').slice(0, 1)).toEqual(['P 19.5 F 10.5 C 90']);
      expect(texts('.macros-shown')[4]).toBe('F 0 C 90');
    });

    it('adds up the day, and without targets splits the bar by the calories of each macro', () => {
      open(oats, toast);
      expect(all('app-target-bar')).toEqual([]);
      expect(page.text('.totals-kcal .num')).toBe('705');
      expect(texts('.totals-macro')).toEqual(['Protein 24.5 g', 'Fat 12.5 g', 'Carbs 118 g']);
      expect(all('.split span').map((el) => Number(el.style.flexGrow))).toEqual([98, 112.5, 472]);
    });

    it('shows the day against the targets that hold on it', () => {
      open(oats, toast);
      const [req, ...others] = goalRequests(http);
      expect(others).toEqual([]);
      expect(req.request.url).toBe(`/api/goals/${TODAY}`);
      req.flush(fakeGoal());
      fixture.detectChanges();
      expect(page.text('.totals-kcal')).toBe('705 / 2,400 kcal');
      expect(texts('.totals-macro')).toEqual(['Protein 24.5 / 175 g', 'Fat 12.5 / 65 g', 'Carbs 118 / 280 g']);
      expect(all('app-target-bar').length).toBe(4);
      expect(page.el('.split')).toBeNull();
      // Another day can have others
      all('.week-day')[3].click();
      answer(fakeDay([toast], { date: '2026-12-24' }));
      expect(page.text('.totals-kcal')).toBe('150 kcal');
    });

    it('leads to Plan without targets, but not on a day before today, which gets none', () => {
      open(oats);
      goalRequests(http).forEach((req) => req.flush(NO_GOAL));
      fixture.detectChanges();
      expect(page.text('.no-targets')).toBe('No targets yet Set a goal to get daily targets.');
      expect(page.el('.no-targets')!.getAttribute('href')).toBe('/plan');
      all('.week-day')[3].click();
      answer(fakeDay([], { date: '2026-12-24' }));
      goalRequests(http).forEach((req) => req.flush(NO_GOAL));
      fixture.detectChanges();
      expect(page.el('.no-targets')).toBeNull();
    });

    it('is shown without targets when they could not be loaded', () => {
      open(oats);
      goalRequests(http)[0].flush({}, SERVER_ERROR);
      fixture.detectChanges();
      expect(page.text('.totals-kcal')).toBe('555 kcal');
      expect(page.el('.load-failed')).toBeNull();
    });

    it('says that an empty day has nothing yet', () => {
      open();
      expect(page.text('.empty-day')).toBe('Nothing logged yet.');
      expect(page.text('ion-footer .btn-primary')).toBe('Add food');
      expect(all('.split span').length).toBe(0);
    });

    it('shows that it is loading, and offers to try again when that failed', () => {
      enter();
      expect(page.el('ion-spinner')).toBeTruthy();
      const req = http.expectOne(dayUrl());
      req.flush({}, SERVER_ERROR);
      fixture.detectChanges();
      expect(page.el('ion-spinner')).toBeNull();
      expect(page.text('.load-failed p')).toBe(loadError({ status: 500 } as never));
      page.click('.load-failed ion-button');
      expect(page.el('.load-failed')).toBeNull();
      answer(fakeDay([oats]));
      expect(names()).toEqual(['Oats']);
    });

    it('keeps the day on screen while and after refreshing it fails', () => {
      open(oats);
      enter();
      expect(names()).toEqual(['Oats']);
      http.expectOne(dayUrl()).flush({}, SERVER_ERROR);
      fixture.detectChanges();
      expect(names()).toEqual(['Oats']);
    });
  });

  describe('choosing a day', () => {
    it('shows the day tapped in the week strip', () => {
      open(oats);
      all('.week-day')[3].click();
      fixture.detectChanges();
      expect(title()).toBe('Yesterday');
      expect(names()).toEqual([]);
      answer(fakeDay([toast], { date: '2026-12-24' }));
      expect(names()).toEqual(['Toast']);
    });

    it('goes back to today with a button that only other days have', () => {
      open(oats);
      expect(page.el('.to-today')).toBeNull();
      all('.week-day')[3].click();
      answer(fakeDay([toast], { date: '2026-12-24' }));
      page.click('.to-today');
      answer(fakeDay([oats]));
      expect(title()).toBe('Today');
      expect(page.el('.to-today')).toBeNull();
    });

    it('shows other weeks without leaving the day', () => {
      open(oats);
      page.click('.week-nav.next');
      expect(texts('ol .week-num')[0]).toBe('28');
      expect(title()).toBe('Today');
      page.click('.week-nav:not(.next)');
      page.click('.week-nav:not(.next)');
      expect(texts('ol .week-num')[0]).toBe('14');
    });

    it('names the day tapped by the new today when midnight passed on screen', () => {
      open();
      setNow(2026, 11, 26, 0, 5);
      all('.week-day')[3].click();
      fixture.detectChanges();
      expect(title()).toBe('Thu 24 Dec');
      answer(fakeDay([], { date: '2026-12-24' }));
    });

    it('opens the date picker from the title, and shows the date chosen with its week', async () => {
      open();
      openSheet.and.resolveTo({ role: 'confirm', data: '2025-02-28' });
      page.click('app-large-title ion-title');
      expect(openSheet).toHaveBeenCalledOnceWith(DateSheetComponent, jasmine.objectContaining({ props: { date: TODAY } }));
      await tick();
      expect(title()).toBe('Fri 28 Feb');
      expect(page.text('.full-date')).toBe('Friday, 28 February 2025');
      expect(texts('ol .week-num')[0]).toBe('24');
      answer(fakeDay([], { date: '2025-02-28' }));
    });

    it('has a button for the date picker, too', () => {
      open();
      page.click('button[aria-label="Choose a date"]');
      expect(openSheet).toHaveBeenCalledTimes(1);
    });
  });

  describe('coming back', () => {
    it('after midnight moves from the old today to the new one', () => {
      open(oats);
      setNow(2026, 11, 26, 0, 5);
      enter();
      expect(title()).toBe('Today');
      expect(page.text('.full-date')).toBe('Saturday, 26 December 2026');
      answer(fakeDay([], { date: '2026-12-26' }));
    });

    it('after midnight stays on another day, which gets its new name', () => {
      open();
      all('.week-day')[3].click();
      answer(fakeDay([], { date: '2026-12-24' }));
      setNow(2026, 11, 26, 0, 5);
      enter();
      expect(title()).toBe('Thu 24 Dec');
      answer(fakeDay([], { date: '2026-12-24' }));
    });

    it('after midnight stays on the day foods are being added to', async () => {
      let close!: (result: object) => void;
      const closed = new Promise((resolve) => (close = resolve));
      createModal.and.resolveTo({ present: async () => undefined, onDidDismiss: () => closed });
      open();
      page.click('ion-footer .btn-primary');
      await tick();
      setNow(2026, 11, 26, 0, 5);
      document.dispatchEvent(new Event('visibilitychange'));
      fixture.detectChanges();
      expect(title()).toBe('Yesterday');
      answer();
      close({ role: 'cancel' });
      await tick();
      enter();
      expect(title()).toBe('Yesterday');
      answer();
    });

    it('after midnight stays on that day also while a new food is made for it', async () => {
      const router = TestBed.inject(Router);
      router.resetConfig([{ path: '**', component: OtherPage }]);
      await router.navigateByUrl('/log');
      spyOn(TestBed.inject(NavController), 'navigateForward').and.callFake((url) => router.navigateByUrl(url as string));
      createModal.and.resolveTo({
        present: async () => undefined,
        onDidDismiss: async () => ({ role: 'leave', data: { url: '/library/foods/new' } }),
      });
      open();
      page.click('ion-footer .btn-primary');
      await tick();
      await router.navigateByUrl('/library/foods/new');
      setNow(2026, 11, 26, 0, 5);
      document.dispatchEvent(new Event('visibilitychange'));
      fixture.detectChanges();
      expect(title()).toBe('Yesterday');
      answer();
      createModal.calls.reset();
      await router.navigateByUrl('/nutrition');
      expect(createModal).not.toHaveBeenCalled();
      // No longer adding
      page.click('ion-footer .btn-primary');
      await tick();
      expect(createModal).toHaveBeenCalledTimes(1);
    });

    it('to an app that was in the background counts too', () => {
      open();
      setNow(2026, 11, 26, 7, 0);
      document.dispatchEvent(new Event('visibilitychange'));
      fixture.detectChanges();
      expect(page.text('.full-date')).toBe('Saturday, 26 December 2026');
      answer(fakeDay([], { date: '2026-12-26' }));
    });
  });

  describe('changing and deleting an entry', () => {
    it('opens the entry that is tapped', async () => {
      open(oats, toast);
      all('app-entry-row ion-item')[1].click();
      await tick();
      const [{ component, componentProps }] = createModal.calls.mostRecent().args;
      expect(component).toBe(FoodWindowComponent);
      expect(componentProps).toEqual({ entry: toast, date: TODAY });
    });

    const job = () => softDelete.calls.mostRecent().args[0] as SoftDelete;
    const send = (request: Observable<unknown>) => request.subscribe({ error: () => undefined });

    it('takes a swiped entry off the day at once, and Undo puts it back', () => {
      open(oats, toast);
      page.click('ion-item-option[aria-label="Delete Oats"]');
      expect(job().title).toBe('Entry deleted');
      expect(job().sub).toBe('Oats');
      job().hide();
      fixture.detectChanges();
      expect(names()).toEqual(['Toast']);
      expect(page.text('.totals-kcal .num')).toBe('150');
      job().restore();
      fixture.detectChanges();
      expect(names()).toEqual(['Oats', 'Toast']);
      expect(page.text('.totals-kcal .num')).toBe('705');
    });

    it('does the same for Delete in its window, and stays without it once it was sent', async () => {
      open(oats, toast);
      createModal.and.resolveTo({ present: async () => undefined, onDidDismiss: async () => ({ role: 'delete' }) });
      all('app-entry-row ion-item')[0].click();
      await tick();
      job().hide();
      send(job().commit());
      http.expectOne({ method: 'DELETE', url: '/api/log-entries/e1' }).flush(null, NO_CONTENT);
      enter();
      // As it was before the delete
      answer(fakeDay([oats, toast]));
      expect(names()).toEqual(['Toast']);
    });
  });

  describe('the partly-logged mark', () => {
    const menu = async () => {
      page.click('button[aria-label="Day options"]');
      await tick();
    };
    const offered = () => (openMenu.calls.mostRecent().args[0] as { text: string }[]).map(({ text }) => text);
    const markUrl = `${dayUrl()}/partly-logged`;

    it('is set and taken off in the menu of the day, an empty one too', async () => {
      open();
      expect(page.el('.partly-logged')).toBeNull();
      openMenu.and.resolveTo('mark');
      await menu();
      expect(offered()).toEqual(['Mark as partly logged']);
      let req = http.expectOne({ method: 'PUT', url: markUrl });
      expect(req.request.body).toEqual({ partlyLogged: true });
      req.flush({ date: TODAY, partlyLogged: true });
      fixture.detectChanges();
      expect(page.text('.partly-logged p')).toBe('Partly logged Left out of your averages.');

      await menu();
      expect(offered()).toEqual(['Mark as logged']);
      req = http.expectOne(markUrl);
      expect(req.request.body).toEqual({ partlyLogged: false });
      req.flush({ date: TODAY, partlyLogged: false });
      fixture.detectChanges();
      expect(page.el('.partly-logged')).toBeNull();
    });

    it('is taken off with the button beside it, too', () => {
      enter();
      answer(fakeDay([oats], { partlyLogged: true }));
      page.click('.partly-logged button');
      const req = http.expectOne({ method: 'PUT', url: markUrl });
      expect(req.request.body).toEqual({ partlyLogged: false });
      req.flush({ date: TODAY, partlyLogged: false });
      fixture.detectChanges();
      expect(page.el('.partly-logged')).toBeNull();
    });

    it('sends nothing when the menu is cancelled', async () => {
      open();
      await menu();
      http.expectNone(markUrl);
      expect(page.el('.partly-logged')).toBeNull();
    });

    it('stays as it was when it could not be saved, and says so', async () => {
      open();
      openMenu.and.resolveTo('mark');
      await menu();
      http.expectOne(markUrl).error(new ProgressEvent('offline'));
      fixture.detectChanges();
      expect(page.el('.partly-logged')).toBeNull();
      expect(error).toHaveBeenCalledOnceWith(saveError({ status: 0 } as never));
    });
  });

  it('closes its menu and loads the day of another user who signs in', async () => {
    const dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    spyOn(TestBed.inject(ActionSheetController), 'getTop').and.resolveTo({ dismiss } as unknown as HTMLIonActionSheetElement);
    open(oats);
    TestBed.inject(AuthService).setSession(fakeToken({ id: 'u2' }), 'r2');
    fixture.detectChanges();
    expect(names()).toEqual([]);
    answer(fakeDay([toast]));
    expect(names()).toEqual(['Toast']);
    await tick();
    expect(dismiss).toHaveBeenCalledTimes(1);
  });

  it('has a button for the weigh-in of the day it shows', () => {
    const add = spyOn(TestBed.inject(WeighInActionsService), 'add').and.resolveTo();
    open();
    expect(page.text('ion-footer .add-weigh-in')).toBe('Add weigh-in');
    page.click('ion-footer .add-weigh-in');
    expect(add).toHaveBeenCalledOnceWith(TODAY);
    all('.week-day')[3].click();
    answer(fakeDay([], { date: '2026-12-24' }));
    page.click('ion-footer .add-weigh-in');
    expect(add.calls.mostRecent().args).toEqual(['2026-12-24']);
  });

  it('adds the weigh-in to the new today when midnight passed on screen', () => {
    const add = spyOn(TestBed.inject(WeighInActionsService), 'add').and.resolveTo();
    open();
    setNow(2026, 11, 26, 0, 5);
    page.click('ion-footer .add-weigh-in');
    expect(add).toHaveBeenCalledOnceWith('2026-12-26');
    answer(fakeDay([], { date: '2026-12-26' }));
  });

  describe('adding', () => {
    it('opens the add flow over the day', async () => {
      open();
      page.click('ion-footer .btn-primary');
      await tick();
      expect(createModal).toHaveBeenCalledOnceWith(jasmine.objectContaining({ component: AddFlowComponent }));
    });

    it('opens it once however often the button is tapped, and again once it was closed', async () => {
      open();
      page.click('ion-footer .btn-primary');
      page.click('ion-footer .btn-primary');
      await tick();
      expect(createModal).toHaveBeenCalledTimes(1);
      page.click('ion-footer .btn-primary');
      await tick();
      expect(createModal).toHaveBeenCalledTimes(2);
    });

    it('comes back to it when the form of a new food could not be loaded', async () => {
      const router = TestBed.inject(Router);
      router.resetConfig([
        { path: 'log', component: OtherPage },
        { path: '**', loadComponent: () => Promise.reject(new Error('offline')) },
      ]);
      await router.navigateByUrl('/log');
      const left = { url: '/library/foods/new', time: '07:30' };
      let failed!: Promise<unknown>;
      spyOn(TestBed.inject(NavController), 'navigateForward').and.callFake((url) => {
        failed = router.navigateByUrl(url as string).catch(() => undefined);
        return Promise.resolve(false);
      });
      createModal.and.returnValues(
        Promise.resolve({ present: async () => undefined, onDidDismiss: async () => ({ role: 'leave', data: left }) }),
        Promise.resolve({ present: async () => undefined, onDidDismiss: async () => ({ role: 'cancel' }) }),
      );
      open();
      page.click('ion-footer .btn-primary');
      await tick();
      await failed;
      await tick();
      expect(createModal).toHaveBeenCalledTimes(2);
      expect(createModal.calls.mostRecent().args[0].componentProps.returning).toBe(left);
    });

    it('moves to the new today first when midnight passed on screen', () => {
      open();
      setNow(2026, 11, 26, 0, 5);
      page.click('ion-footer .btn-primary');
      expect(TestBed.inject(FoodLogService).date()).toBe('2026-12-26');
      answer(fakeDay([], { date: '2026-12-26' }));
    });
  });
});
