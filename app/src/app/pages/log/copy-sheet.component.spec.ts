import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { CopySource } from '../../core/food-log.service';
import { saveError } from '../../core/save-error';
import { pageDriver } from '../../shared/page.testing';
import { CopySheetComponent } from './copy-sheet.component';
import { fakeDay, logProviders, NOT_FOUND, putInModal, SERVER_ERROR } from './log.testing';

describe('CopySheetComponent', () => {
  const TODAY = '2026-12-25';
  const TOMORROW = '2026-12-26';
  const chosen: CopySource = { entryIds: ['e1', 'e2'] };

  let fixture: ComponentFixture<CopySheetComponent>;
  let sheet: ReturnType<typeof pageDriver>;
  let http: HttpTestingController;
  let dismiss: jasmine.Spy;

  const open = (source: CopySource = chosen) => {
    fixture = TestBed.createComponent(CopySheetComponent);
    Object.assign(fixture.componentInstance, { source, title: 'Copy to', helper: '2 entries' });
    ({ dismiss } = putInModal(fixture));
    sheet = pageDriver(fixture);
    fixture.detectChanges();
  };
  const shortcuts = () =>
    Array.from<HTMLIonButtonElement>((fixture.nativeElement as HTMLElement).querySelectorAll('.shortcuts ion-button'));
  const shortcutTexts = () => shortcuts().map((button) => button.textContent!.replace(/\s+/g, ' ').trim());
  const primary = () => sheet.el<HTMLIonButtonElement>('ion-button.btn-primary')!;
  /** One of the two days that have a button */
  const copyTo = (index: number) => {
    shortcuts()[index].click();
    fixture.detectChanges();
    primary().click();
  };
  const primaryText = () => sheet.text('ion-button.btn-primary');
  const picker = () => sheet.el<HTMLIonDatetimeElement>('ion-datetime')!;
  /** The picker tells all the dates that are picked, each time */
  const pick = (value: string[] | string | undefined) => {
    picker().dispatchEvent(new CustomEvent('ionChange', { detail: { value } }));
    fixture.detectChanges();
  };
  const copies = () => http.expectOne({ method: 'POST', url: '/api/log-copies' });

  beforeEach(() => {
    jasmine.clock().install();
    // Already the next day in UTC, or still the day before, for most of the world
    jasmine.clock().mockDate(new Date(2026, 11, 25, 23, 55));
    TestBed.configureTestingModule({ providers: logProviders });
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    clearStoredSession();
    jasmine.clock().uninstall();
    http.verify();
  });

  it('says what is copied, and offers today and tomorrow with their dates', () => {
    open();
    expect(sheet.text('h2')).toBe('Copy to');
    expect(sheet.text('.sheet-helper')).toBe('2 entries');
    expect(shortcutTexts()).toEqual(['Today Fri 25 Dec', 'Tomorrow Sat 26 Dec']);
  });

  it('picks a day with its button and takes it off again, as the calendar does', () => {
    open();
    shortcuts()[1].click();
    fixture.detectChanges();
    expect(primaryText()).toBe('Copy to Sat 26 Dec');
    expect(shortcuts().map((button) => button.classList.contains('chosen'))).toEqual([false, true]);
    expect(picker().value).toEqual([TOMORROW]);
    pick([TOMORROW, '2026-12-28']);
    shortcuts()[1].click();
    fixture.detectChanges();
    expect(primaryText()).toBe('Copy to Mon 28 Dec');
    http.expectNone(() => true);
  });

  it('copies to tomorrow, and closes with what Undo needs', () => {
    open();
    copyTo(1);
    const req = copies();
    expect(req.request.body).toEqual({ entryIds: ['e1', 'e2'], dates: [TOMORROW] });
    expect(dismiss).not.toHaveBeenCalled();
    req.flush({ id: 'c1', entries: 2 });
    expect(dismiss).toHaveBeenCalledOnceWith({ id: 'c1', entries: 2, dates: [TOMORROW] }, 'confirm');
  });

  it('leaves out the shortcut to the day that is copied, but not for chosen entries', () => {
    open({ fromDate: TODAY });
    expect(shortcutTexts()).toEqual(['Tomorrow Sat 26 Dec']);
    open({ fromDate: TOMORROW });
    expect(shortcutTexts()).toEqual(['Today Fri 25 Dec']);
    open({ fromDate: '2026-12-20' });
    expect(shortcuts().length).toBe(2);
  });

  it('keeps the day that is copied from being picked, but not that of chosen entries', () => {
    open({ fromDate: TODAY });
    expect(picker().isDateEnabled!(TODAY)).toBeFalse();
    expect(picker().isDateEnabled!(TOMORROW)).toBeTrue();
    open();
    expect(picker().isDateEnabled!(TODAY)).toBeTrue();
  });

  describe('the picker', () => {
    it('takes several dates, within those the API takes', () => {
      open();
      expect(picker().multiple).toBeTrue();
      expect([picker().min, picker().max, picker().firstDayOfWeek]).toEqual(['1900-01-01', '2199-12-31', 1]);
    });

    it('copies nothing until its button is tapped, which says to where', () => {
      open();
      expect(primary().disabled).toBeTrue();
      expect(primaryText()).toBe('Copy to chosen days');
      pick(['2027-01-01']);
      expect(primaryText()).toBe('Copy to Fri 1 Jan');
      pick(['2027-01-01', '2026-12-20', '2026-12-28']);
      expect(primaryText()).toBe('Copy to 3 days');
      expect(primary().disabled).toBeFalse();
      http.expectNone(() => true);
      primary().click();
      const req = copies();
      expect(req.request.body.dates).toEqual(['2027-01-01', '2026-12-20', '2026-12-28']);
      req.flush({ id: 'c1', entries: 6 });
      expect(dismiss.calls.mostRecent().args[0].dates.length).toBe(3);
    });

    it('follows dates that are taken off again, the last one too', () => {
      open();
      for (const none of [[], undefined]) {
        pick(['2027-01-01', '2026-12-20']);
        pick(['2026-12-20']);
        expect(primaryText()).toBe('Copy to Sun 20 Dec');
        pick(none);
        expect(primary().disabled).toBeTrue();
      }
    });
  });

  it('sends one copy however often it is tapped', () => {
    open();
    copyTo(1);
    fixture.detectChanges();
    expect(shortcuts().every((button) => button.disabled)).toBeTrue();
    expect(primary().disabled).toBeTrue();
    expect(sheet.el('.days')!.hasAttribute('inert')).toBeTrue();
    primary().click();
    copies().flush({ id: 'c1', entries: 2 });
  });

  it('stays open with the picked dates when copying failed, and says why', () => {
    open();
    pick(['2027-01-01']);
    primary().click();
    copies().error(new ProgressEvent('offline'));
    fixture.detectChanges();
    expect(sheet.text('.field-error')).toBe(saveError({ status: 0 } as never));
    expect(primaryText()).toBe('Copy to Fri 1 Jan');
    expect(primary().disabled).toBeFalse();
    expect(dismiss).not.toHaveBeenCalled();
  });

  it('closes when an entry is gone, as trying again could not work', () => {
    open();
    copyTo(1);
    copies().flush({}, NOT_FOUND);
    expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'gone');
  });

  it('closes when the day has no entries any more', () => {
    open({ fromDate: TODAY });
    copyTo(0);
    copies().flush({}, { status: 400, statusText: 'Bad Request' });
    expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'gone');
  });

  it('closes after the day on screen has its copies, or could not be loaded again', () => {
    for (const answered of [true, false]) {
      open();
      copyTo(0);
      copies().flush({ id: 'c1', entries: 2 });
      expect(dismiss).not.toHaveBeenCalled();
      const reload = http.expectOne(`/api/days/${TODAY}`);
      if (answered) reload.flush(fakeDay());
      else reload.flush({}, SERVER_ERROR);
      expect(dismiss).toHaveBeenCalledTimes(1);
    }
  });
});
