import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { pageDriver } from '../../shared/page.testing';
import { DateSheetComponent } from './date-sheet.component';
import { logProviders, putInModal } from './log.testing';

describe('The date picker', () => {
  let fixture: ComponentFixture<unknown>;
  let sheet: ReturnType<typeof pageDriver>;
  let http: HttpTestingController;
  let dismiss: jasmine.Spy;

  const open = async (component: Type<unknown>, props: object) => {
    fixture = TestBed.createComponent(component);
    Object.assign(fixture.componentInstance as object, props);
    ({ dismiss } = putInModal(fixture));
    sheet = pageDriver(fixture);
    await sheet.settle();
  };
  const primary = () => sheet.el<HTMLIonButtonElement>('ion-button.btn-primary')!;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: logProviders });
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    clearStoredSession();
  });

  describe('DateSheetComponent', () => {
    const choose = (value: string) =>
      sheet.el('ion-datetime')!.dispatchEvent(new CustomEvent('ionChange', { detail: { value } }));

    it('closes with the date that is tapped', async () => {
      await open(DateSheetComponent, { date: '2026-12-25' });
      const picker = sheet.el<HTMLIonDatetimeElement>('ion-datetime')!;
      expect([picker.min, picker.max, picker.firstDayOfWeek]).toEqual(['1900-01-01', '2199-12-31', 1]);
      choose('2025-02-28');
      expect(dismiss).toHaveBeenCalledOnceWith('2025-02-28', 'confirm');
    });

    it('stays open while the month and year are chosen', async () => {
      await open(DateSheetComponent, { date: '2026-12-25' });
      sheet.el('ion-datetime')!.classList.add('month-year-picker-open');
      choose('2025-12-25');
      expect(dismiss).not.toHaveBeenCalled();
    });

    it('has a shortcut to today', async () => {
      await open(DateSheetComponent, { date: '2025-02-28' });
      jasmine.clock().withMock(() => {
        // Already the next day in UTC, or still the day before, for most of the world
        for (const [hour, minute] of [[0, 5], [23, 55]]) {
          jasmine.clock().mockDate(new Date(2026, 11, 25, hour, minute));
          primary().click();
          expect(dismiss.calls.mostRecent().args).toEqual(['2026-12-25', 'confirm']);
        }
      });
    });
  });
});
