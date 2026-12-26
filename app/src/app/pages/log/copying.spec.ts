import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { Platform } from '@ionic/angular';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { LogEntry } from '../../core/food-log.service';
import { saveError } from '../../core/save-error';
import { pageDriver } from '../../shared/page.testing';
import { BottomSheetService } from '../../shared/ui/bottom-sheet.service';
import { FullModalService } from '../../shared/ui/full-modal.service';
import { NoticeService } from '../../shared/ui/notice.service';
import { OverflowMenuService } from '../../shared/ui/overflow-menu.service';
import { UndoToastService } from '../../shared/ui/undo-toast.service';
import { CopySheetComponent } from './copy-sheet.component';
import { LogPage } from './log.page';
import { fakeDay, goalRequests, fakeEntry, fakeQuickAdd, logProviders, NO_CONTENT, NOT_FOUND, SERVER_ERROR } from './log.testing';

describe('Copying on the Log tab', () => {
  const TODAY = '2026-12-25';
  const YESTERDAY = '2026-12-24';
  const TOMORROW = '2026-12-26';
  const oats = fakeEntry();
  const toast = fakeEntry({ id: 'e2', name: 'Toast', time: '09:00' });
  const lunch = fakeQuickAdd({ time: '12:30' });
  const dayUrl = (date = TODAY) => `/api/days/${date}`;

  let fixture: ComponentFixture<LogPage>;
  let page: ReturnType<typeof pageDriver>;
  let http: HttpTestingController;
  let openSheet: jasmine.Spy;
  let openWindow: jasmine.Spy;
  let openMenu: jasmine.Spy;
  let copied: jasmine.Spy;
  let clear: jasmine.Spy;
  let error: jasmine.Spy;

  const all = <T extends HTMLElement>(selector: string) =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<T>(selector));
  const names = () => all('.entry-name').map((el) => el.textContent!.trim());
  const footer = () => all('ion-footer ion-button').map((el) => el.textContent!.trim());
  const boxes = () => all<HTMLIonCheckboxElement>('app-entry-row ion-checkbox');
  const checked = () => boxes().map((box) => box.checked);
  const copyButton = () => page.el<HTMLIonButtonElement>('ion-footer .btn-primary')!;

  const answer = (day = fakeDay()) => {
    http.expectOne(dayUrl(day.date)).flush(day);
    fixture.detectChanges();
  };
  const open = (...entries: LogEntry[]) => {
    fixture.componentInstance.ionViewWillEnter();
    fixture.detectChanges();
    answer(fakeDay(entries));
  };
  /** Lets what was awaited go on; timers stand still, as the clock is mocked */
  const tick = async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
    fixture.detectChanges();
  };
  const menu = async (choice: string | null) => {
    openMenu.and.resolveTo(choice);
    page.click('button[aria-label="Day options"]');
    await tick();
  };
  const offered = () => (openMenu.calls.mostRecent().args[0] as { text: string }[]).map(({ text }) => text);
  /** Ionic turns the checkbox itself and then says so */
  const tap = (index: number) => {
    const box = boxes()[index];
    box.checked = !box.checked;
    box.dispatchEvent(new CustomEvent('ionChange', { detail: { checked: box.checked } }));
    fixture.detectChanges();
  };
  const select = async (...indexes: number[]) => {
    await menu('select');
    indexes.forEach(tap);
  };
  const undo = () => (copied.calls.mostRecent().args[1] as () => void)();
  const said = () => copied.calls.allArgs().map(([what]) => what as string);

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 11, 25, 12, 0));
    TestBed.configureTestingModule({ providers: logProviders });
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    http = TestBed.inject(HttpTestingController);
    openSheet = spyOn(TestBed.inject(BottomSheetService), 'open').and.resolveTo({ role: 'cancel' });
    openWindow = spyOn(TestBed.inject(FullModalService), 'open').and.resolveTo({ role: 'cancel' });
    openMenu = spyOn(TestBed.inject(OverflowMenuService), 'open').and.resolveTo(null);
    spyOn(TestBed.inject(UndoToastService), 'softDelete').and.resolveTo('deleted');
    const notices = TestBed.inject(NoticeService);
    copied = spyOn(notices, 'copied').and.resolveTo();
    clear = spyOn(notices, 'clear');
    error = spyOn(notices, 'error').and.resolveTo();
    fixture = TestBed.createComponent(LogPage);
    page = pageDriver(fixture);
    fixture.detectChanges();
  });

  afterEach(() => {
    clearStoredSession();
    jasmine.clock().uninstall();
    // Asked for with every day
    goalRequests(http);
    http.verify();
  });

  describe('selecting entries', () => {
    it('is offered in the menu of a day with entries, as is copying the day', async () => {
      open(oats);
      await menu(null);
      expect(offered()).toEqual(['Copy day to…', 'Select entries', 'Mark as partly logged']);
      expect(boxes().length).toBe(0);
    });

    it('is not offered on an empty day', async () => {
      open();
      await menu(null);
      expect(offered()).toEqual(['Mark as partly logged']);
    });

    it('starts with none, and counts those that are tapped', async () => {
      open(oats, toast, lunch);
      await select();
      expect(checked()).toEqual([false, false, false]);
      expect(footer()).toEqual(['Cancel', 'Copy entries']);
      expect(copyButton().disabled).toBeTrue();
      tap(0);
      expect(footer()[1]).toBe('Copy 1 entry');
      tap(2);
      expect(checked()).toEqual([true, false, true]);
      expect(footer()[1]).toBe('Copy 2 entries');
      expect(copyButton().disabled).toBeFalse();
      tap(0);
      expect(checked()).toEqual([false, false, true]);
      expect(footer()[1]).toBe('Copy 1 entry');
    });

    it('keeps the entries from being opened or deleted', async () => {
      open(oats);
      await select();
      expect(page.el('ion-item-option')).toBeNull();
      page.click('app-entry-row ion-item');
      expect(openWindow).not.toHaveBeenCalled();
    });

    it('ends with Cancel, and starts empty the next time', async () => {
      open(oats);
      await select(0);
      page.click('ion-footer .btn-secondary');
      expect(boxes().length).toBe(0);
      expect(footer()).toEqual(['Add weigh-in', 'Add food']);
      await select();
      expect(checked()).toEqual([false]);
    });

    it('ends when another day is shown, the page is left or another user signs in', async () => {
      open(oats);
      await select(0);
      all('.week-day')[3].click();
      answer(fakeDay([toast], { date: YESTERDAY }));
      expect(boxes().length).toBe(0);

      await select(0);
      fixture.componentInstance.ionViewWillLeave();
      fixture.detectChanges();
      expect(boxes().length).toBe(0);

      await select(0);
      TestBed.inject(AuthService).setSession(fakeToken({ id: 'u2' }), 'r2');
      fixture.detectChanges();
      answer(fakeDay([toast], { date: YESTERDAY }));
      expect(boxes().length).toBe(0);
    });

    it("ends with Android's back button, which is the app's again afterwards", async () => {
      const unsubscribe = jasmine.createSpy('unsubscribe');
      const listen = spyOn(TestBed.inject(Platform).backButton, 'subscribeWithPriority').and.returnValue({
        unsubscribe,
      } as never);
      open(oats);
      expect(listen).not.toHaveBeenCalled();
      await select(0);
      expect(listen).toHaveBeenCalledTimes(1);
      const [priority, back] = listen.calls.mostRecent().args;
      // Above the app's own (1), below that of open menus (99)
      expect(priority).toBeGreaterThan(1);
      expect(priority).toBeLessThan(99);
      void back(() => undefined);
      fixture.detectChanges();
      expect(boxes().length).toBe(0);
      expect(unsubscribe).toHaveBeenCalledTimes(1);
    });

    it('leaves out an entry that is gone after a refresh', async () => {
      open(oats, toast);
      await select(0, 1);
      open(toast);
      expect(footer()[1]).toBe('Copy 1 entry');
      page.click('ion-footer .btn-primary');
      expect(openSheet.calls.mostRecent().args[1].props.source).toEqual({ entryIds: ['e2'] });
    });
  });

  describe('copying the chosen entries', () => {
    it('opens the sheet for them, once', async () => {
      open(oats, toast, lunch);
      await select(2, 0);
      page.click('ion-footer .btn-primary');
      page.click('ion-footer .btn-primary');
      expect(openSheet).toHaveBeenCalledOnceWith(CopySheetComponent, {
        label: 'Copy 2 entries to',
        props: {
          source: { entryIds: ['e1', 'q1'] },
          title: 'Copy 2 entries to',
          helper: 'Friday, 25 December 2026',
        },
      });
    });

    it('says how many went where, and stops selecting', async () => {
      open(oats, toast);
      for (const [dates, entries, notice] of [
        [[TOMORROW], 2, '2 entries copied to tomorrow'],
        [['2027-01-02'], 1, '1 entry copied to Sat 2 Jan'],
        [[TODAY, TOMORROW, '2027-01-02'], 6, '2 entries copied to 3 days'],
      ] as const) {
        await select(0);
        openSheet.and.resolveTo({ role: 'confirm', data: { id: 'c1', entries, dates } });
        page.click('ion-footer .btn-primary');
        await tick();
        expect(said().pop()).toBe(notice);
        expect(boxes().length).toBe(0);
      }
    });

    it('keeps the selection when the sheet is closed without copying', async () => {
      open(oats, toast);
      await select(1);
      page.click('ion-footer .btn-primary');
      await tick();
      expect(checked()).toEqual([false, true]);
      expect(copied).not.toHaveBeenCalled();
    });

    it('says when one was gone, and keeps the others selected', async () => {
      open(oats, toast);
      await select(0, 1);
      openSheet.and.resolveTo({ role: 'gone' });
      page.click('ion-footer .btn-primary');
      await tick();
      expect(error).toHaveBeenCalledOnceWith('Nothing was copied. An entry was deleted meanwhile, maybe on another device.');
      answer(fakeDay([toast]));
      expect(names()).toEqual(['Toast']);
      expect(checked()).toEqual([true]);
    });
  });

  describe('copying the day', () => {
    it('opens the sheet for the day on screen', async () => {
      open(oats, toast);
      await menu('copy');
      expect(openSheet).toHaveBeenCalledOnceWith(CopySheetComponent, {
        label: 'Copy day to',
        props: { source: { fromDate: TODAY }, title: 'Copy day to', helper: 'Friday, 25 December 2026, 2 entries' },
      });
    });

    it('names the day by the new today when midnight passed on screen', async () => {
      open(oats);
      jasmine.clock().mockDate(new Date(2026, 11, 26, 0, 5));
      await menu(null);
      expect(page.text('app-large-title ion-title')).toBe('Yesterday');
    });
  });

  describe('Copy yesterday', () => {
    const button = () => page.el<HTMLIonButtonElement>('.copy-day-before');
    const copies = () => http.expectOne({ method: 'POST', url: '/api/log-copies' });

    it('is offered on an empty day only', () => {
      open(oats);
      expect(button()).toBeNull();
      open();
      expect(button()!.textContent!.trim()).toBe('Copy yesterday');
    });

    it('fills the day with one tap, and once however often it is tapped', async () => {
      open();
      button()!.click();
      fixture.detectChanges();
      expect(button()!.disabled).toBeTrue();
      button()!.click();
      const req = copies();
      expect(req.request.body).toEqual({ fromDate: YESTERDAY, dates: [TODAY] });
      req.flush({ id: 'c1', entries: 2 });
      fixture.detectChanges();
      // Until the copies are on screen
      expect(button()!.disabled).toBeTrue();
      answer(fakeDay([oats, toast]));
      expect(names()).toEqual(['Oats', 'Toast']);
      expect(said()).toEqual(['Day copied to today']);
    });

    it('is the day before the one on screen, and called so on another day than today', () => {
      open();
      all('.week-day')[5].click();
      answer(fakeDay([], { date: TOMORROW }));
      expect(button()!.textContent!.trim()).toBe('Copy the day before');
      all('.week-day')[3].click();
      answer(fakeDay([], { date: YESTERDAY }));
      button()!.click();
      const req = copies();
      expect(req.request.body).toEqual({ fromDate: '2026-12-23', dates: [YESTERDAY] });
      req.flush({}, SERVER_ERROR);
    });

    it('says when there is nothing to copy', () => {
      open();
      button()!.click();
      copies().flush({}, { status: 400, statusText: 'Bad Request' });
      fixture.detectChanges();
      expect(error).toHaveBeenCalledOnceWith('There is nothing to copy from yesterday.');
      expect(button()!.disabled).toBeFalse();
    });

    it('says when it failed, and can be tried again', () => {
      open();
      button()!.click();
      copies().error(new ProgressEvent('offline'));
      fixture.detectChanges();
      expect(error).toHaveBeenCalledOnceWith(saveError({ status: 0 } as never));
      expect(button()!.disabled).toBeFalse();
    });
  });

  describe('Undo', () => {
    const copyYesterday = () => {
      open();
      page.click('.copy-day-before');
      http.expectOne('/api/log-copies').flush({ id: 'c1', entries: 2 });
      answer(fakeDay([oats, toast]));
    };
    const undoRequest = () => http.expectOne({ method: 'DELETE', url: '/api/log-copies/c1' });

    it('takes the whole copy off the day', () => {
      copyYesterday();
      undo();
      undoRequest().flush(null, NO_CONTENT);
      answer(fakeDay());
      expect(names()).toEqual([]);
      expect(error).not.toHaveBeenCalled();
    });

    it('counts as done when nothing of the copy is left', () => {
      copyYesterday();
      undo();
      undoRequest().flush({}, NOT_FOUND);
      answer(fakeDay());
      expect(error).not.toHaveBeenCalled();
    });

    it('says when it failed, and is offered again', () => {
      copyYesterday();
      undo();
      undoRequest().error(new ProgressEvent('offline'));
      expect(error).toHaveBeenCalledOnceWith(saveError({ status: 0 } as never));
      expect(said()).toEqual(['Day copied to today', 'Day copied to today']);
      undo();
      undoRequest().flush(null, NO_CONTENT);
      answer(fakeDay());
      expect(names()).toEqual([]);
    });

    it('gives way to a form or a delete, which its notice would cover', async () => {
      copyYesterday();
      for (const act of [
        () => page.click('app-entry-row ion-item'),
        () => page.click('ion-item-option'),
        () => void menu('copy'),
      ]) {
        clear.calls.reset();
        act();
        await tick();
        expect(clear).toHaveBeenCalled();
      }
    });
  });
});
