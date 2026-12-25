import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { saveError } from '../../core/save-error';
import { WeighIn, WeighInsService } from '../../core/weigh-ins.service';
import { pageDriver } from '../../shared/page.testing';
import { putInModal } from '../log/log.testing';
import { TODAY, expectLoad, trendsProviders, weighIn } from './trends.testing';
import { WeighInSheetComponent } from './weigh-in-sheet.component';

describe('WeighInSheetComponent', () => {
  let fixture: ComponentFixture<WeighInSheetComponent>;
  let sheet: ReturnType<typeof pageDriver>;
  let http: HttpTestingController;
  let dismiss: jasmine.Spy;
  const yesterday = weighIn('2026-12-24', 73);

  const open = (props: { date: string; weighIn?: WeighIn }, known: WeighIn[] | null = [yesterday]) => {
    if (known) {
      TestBed.inject(WeighInsService).refresh();
      expectLoad(http).answer(known);
    }
    fixture = TestBed.createComponent(WeighInSheetComponent);
    Object.assign(fixture.componentInstance, props);
    ({ dismiss } = putInModal(fixture));
    sheet = pageDriver(fixture);
    fixture.detectChanges();
  };
  const primary = () => sheet.el<HTMLIonButtonElement>('ion-button.btn-primary')!;
  const leave = (name: string) => {
    sheet.field(name)!.dispatchEvent(new CustomEvent('ionBlur'));
    fixture.detectChanges();
  };
  const save = (at: string) => {
    primary().click();
    fixture.detectChanges();
    return http.expectOne({ method: 'PUT', url: `/api/weigh-ins/${at}` });
  };

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 11, 25, 7, 0));
    TestBed.configureTestingModule({ providers: trendsProviders });
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    clearStoredSession();
    jasmine.clock().uninstall();
    http.verify();
  });

  it('saves a weight for the day it opened on, typed with a comma or a point', () => {
    open({ date: TODAY });
    expect(sheet.text('h2')).toBe('Add weigh-in');
    expect(sheet.field('date')!.value).toBe(TODAY);
    expect(primary().disabled).toBeTrue();
    sheet.fill({ weight: '73,2' });
    expect(primary().disabled).toBeFalse();
    const req = save(TODAY);
    expect(req.request.body).toEqual({ weightKg: 73.2 });
    expect(sheet.el('form')!.hasAttribute('inert')).toBeTrue();
    req.flush(weighIn(TODAY, 73.2));
    expect(dismiss).toHaveBeenCalledOnceWith({ saved: weighIn(TODAY, 73.2), replaced: null }, 'confirm');
    expectLoad(http).answer([]);
  });

  it('is sent by Enter too, once', () => {
    open({ date: TODAY });
    sheet.fill({ weight: '73.2' });
    sheet.submit();
    sheet.submit();
    http.expectOne(`/api/weigh-ins/${TODAY}`).flush(weighIn(TODAY, 73.2));
    expectLoad(http).answer([]);
  });

  it('says what the chosen day already has, and hands on what was replaced', () => {
    open({ date: TODAY });
    expect(sheet.text('.replaces')).toBe('');
    sheet.fill({ date: yesterday.date, weight: '72.5' });
    expect(sheet.text('.replaces')).toBe('This day has 73.0 kg. Saving replaces it.');
    save(yesterday.date).flush(weighIn(yesterday.date, 72.5));
    expect(dismiss).toHaveBeenCalledOnceWith(
      { saved: weighIn(yesterday.date, 72.5), replaced: yesterday },
      'confirm',
    );
    expectLoad(http).answer([]);
  });

  it('loads the weigh-ins when nothing has yet, and waits for them, to say what is replaced', () => {
    open({ date: yesterday.date }, null);
    sheet.fill({ weight: '72.5' });
    expect(sheet.text('.replaces')).toBe('Loading your weigh-ins…');
    expect(primary().disabled).toBeTrue();
    expectLoad(http).answer([yesterday]);
    fixture.detectChanges();
    expect(sheet.text('.replaces')).toBe('This day has 73.0 kg. Saving replaces it.');
    expect(primary().disabled).toBeFalse();
  });

  it('can still save when they could not be loaded, and leaves open what was replaced', () => {
    open({ date: yesterday.date }, null);
    expectLoad(http).list.error(new ProgressEvent('offline'));
    sheet.fill({ weight: '72.5' });
    expect(sheet.text('.replaces')).toBe('');
    save(yesterday.date).flush(weighIn(yesterday.date, 72.5));
    expect(dismiss).toHaveBeenCalledOnceWith(
      { saved: weighIn(yesterday.date, 72.5), replaced: undefined },
      'confirm',
    );
    expectLoad(http).answer([]);
  });

  describe('refuses what the API would', () => {
    for (const [typed, message] of [
      ['19.9', 'Enter 20 to 400 kg.'],
      ['400.1', 'Enter 20 to 400 kg.'],
      ['73.25', 'Use at most 1 decimal place.'],
      ['abc', 'Enter a number.'],
    ]) {
      it(`${typed}: ${message}`, () => {
        open({ date: TODAY });
        sheet.fill({ weight: typed });
        leave('weight');
        expect(sheet.text('#weight-error')).toBe(message);
        expect(primary().disabled).toBeTrue();
        sheet.submit();
        http.expectNone(() => true);
      });
    }

    it('but takes the limits themselves', () => {
      open({ date: TODAY });
      for (const weight of ['20', '400.0']) {
        sheet.fill({ weight });
        expect(primary().disabled).toBeFalse();
      }
    });

    it('and does not complain about 7 while 73 is being typed', () => {
      open({ date: TODAY });
      sheet.fill({ weight: '7' });
      expect(sheet.el('#weight-error')).toBeNull();
      leave('weight');
      expect(sheet.text('#weight-error')).toBe('Enter 20 to 400 kg.');
    });

    it('and a day after today, or none', () => {
      open({ date: TODAY });
      sheet.fill({ weight: '73', date: '2026-12-26' });
      expect(sheet.text('#date-error')).toBe('Choose today or an earlier day.');
      expect(primary().disabled).toBeTrue();
      sheet.fill({ date: '' });
      expect(sheet.text('#date-error')).toBe('Choose today or an earlier day.');
      sheet.fill({ date: '1899-12-31' });
      expect(sheet.text('#date-error')).toBe('Choose a day from 1900 on.');
      sheet.fill({ date: '1900-01-01' });
      expect(primary().disabled).toBeFalse();
    });
  });

  it('keeps what was typed when saving failed, and says why', () => {
    open({ date: TODAY });
    sheet.fill({ weight: '73.2' });
    save(TODAY).error(new ProgressEvent('offline'));
    fixture.detectChanges();
    expect(sheet.text('.save-error')).toBe(saveError({ status: 0 } as never));
    expect(sheet.field('weight')!.value).toBe('73.2');
    expect(dismiss).not.toHaveBeenCalled();
    expect(primary().disabled).toBeFalse();
  });

  describe('for a weigh-in from the list', () => {
    it('changes its weight, and not its day', () => {
      open({ date: yesterday.date, weighIn: yesterday });
      expect(sheet.text('h2')).toBe('Edit weigh-in');
      expect(sheet.text('.sheet-helper')).toBe('Thursday, 24 December 2026');
      expect(sheet.field('date')).toBeNull();
      expect(sheet.el('.replaces')).toBeNull();
      expect(sheet.field('weight')!.value).toBe('73');
      sheet.fill({ weight: '72.9' });
      save(yesterday.date).flush(weighIn(yesterday.date, 72.9));
      expectLoad(http).answer([]);
    });

    it('changes one that is still to come too, as after a flight west', () => {
      const tomorrow = weighIn('2026-12-26', 73);
      open({ date: tomorrow.date, weighIn: tomorrow });
      expect(primary().disabled).toBeFalse();
    });

    it('can delete it', () => {
      open({ date: yesterday.date, weighIn: yesterday });
      sheet.click('.delete-weigh-in');
      expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'delete');
    });

    it('which a new one has nothing to', () => {
      open({ date: TODAY });
      expect(sheet.el('.delete-weigh-in')).toBeNull();
    });
  });

  it('closes when the user signs out', () => {
    open({ date: TODAY });
    TestBed.inject(AuthService).logout();
    http.expectOne('/api/auth/logout').flush(null);
    fixture.detectChanges();
    expect(dismiss.calls.mostRecent().args).toEqual([undefined, 'cancel']);
  });
});
