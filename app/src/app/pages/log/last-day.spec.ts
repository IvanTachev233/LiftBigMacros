import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { ConnectionService } from '../../core/connection.service';
import { FoodLogService, LoggedDay } from '../../core/food-log.service';
import { PREFERENCES, PreferencesLike } from '../../core/native';
import { pageDriver } from '../../shared/page.testing';
import { LogPage } from './log.page';
import { fakeDay, fakeEntry, goalRequests, logProviders, NO_CONTENT, SERVER_ERROR } from './log.testing';

describe('The last loaded day, kept on the phone', () => {
  const TODAY = '2026-12-25';
  const YESTERDAY = '2026-12-24';
  const oats = fakeEntry();
  const toast = fakeEntry({ id: 'e2', name: 'Toast', time: '09:00' });
  const dayUrl = (date = TODAY) => `/api/days/${date}`;

  let onPhone: Map<string, string>;
  let fixture: ComponentFixture<LogPage>;
  let page: ReturnType<typeof pageDriver>;
  let http: HttpTestingController;
  let log: FoodLogService;

  const preferences: PreferencesLike = {
    get: async ({ key }) => ({ value: onPhone.get(key) ?? null }),
    set: async ({ key, value }) => void onPhone.set(key, value),
    remove: async ({ key }) => void onPhone.delete(key),
  };
  /** Lets storage answer; timers stand still, as the clock is mocked */
  const settle = async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
    fixture.detectChanges();
  };
  /** Closes the app if it is open, and opens it on the Log tab */
  const open = async (user = 'u1', storage: PreferencesLike | null = preferences) => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [...logProviders, { provide: PREFERENCES, useValue: storage }] });
    http = TestBed.inject(HttpTestingController);
    log = TestBed.inject(FoodLogService);
    TestBed.inject(AuthService).setSession(fakeToken({ id: user }), 'r1');
    fixture = TestBed.createComponent(LogPage);
    page = pageDriver(fixture);
    fixture.componentInstance.ionViewWillEnter();
    await settle();
  };
  const answer = async (day: LoggedDay) => {
    http.expectOne(dayUrl(day.date)).flush(day);
    await settle();
  };
  const noConnection = async (date = TODAY) => {
    http.expectOne(dayUrl(date)).error(new ProgressEvent('offline'));
    await settle();
  };
  const names = () =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.entry-name')).map((el) => el.textContent!.trim());
  const title = () => page.text('app-large-title ion-title');
  const note = () => page.text('.from-phone');
  const failure = () => page.text('.load-failed p');

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 11, 25, 12, 0));
    onPhone = new Map();
  });

  afterEach(() => {
    jasmine.clock().uninstall();
    clearStoredSession();
    // Asked for with every day
    goalRequests(http);
    http.verify();
  });

  it('is there when the app is opened without a connection, and says what it is', async () => {
    await open();
    await answer(fakeDay([oats, toast]));
    expect(note()).toBeUndefined();

    await open();
    await noConnection();
    expect(names()).toEqual(['Oats', 'Toast']);
    expect(title()).toBe('Today');
    expect(note()).toBe('This is the day as it was last loaded.');
    expect(failure()).toBeUndefined();
  });

  it('has what was added and deleted since it was loaded', async () => {
    await open();
    await answer(fakeDay([oats]));
    log.addFood({ date: TODAY, time: toast.time, foodId: 'f1', grams: 60 }).subscribe();
    http.expectOne('/api/log-entries/food').flush(toast);
    log.delete(oats.id).subscribe();
    http.expectOne(`/api/log-entries/${oats.id}`).flush(null, NO_CONTENT);
    await settle();

    await open();
    await noConnection();
    expect(names()).toEqual(['Toast']);
  });

  it('gives way to the answer once there is a connection', async () => {
    await open();
    await answer(fakeDay([oats]));
    await open();
    const { offline } = TestBed.inject(ConnectionService);
    offline.set(true);
    await noConnection();
    expect(names()).toEqual(['Oats']);

    offline.set(false);
    await settle();
    await answer(fakeDay([oats, toast]));
    expect(names()).toEqual(['Oats', 'Toast']);
    expect(note()).toBeUndefined();
  });

  it('is what the app opens on when it is an older one, until the API answers', async () => {
    await open();
    log.show(YESTERDAY);
    log.load().subscribe();
    await answer(fakeDay([toast], { date: YESTERDAY }));
    // The answer for today, asked for on opening, came too late to be shown
    http.expectOne(dayUrl()).flush(fakeDay());

    await open();
    await noConnection();
    expect(title()).toBe('Yesterday');
    expect(names()).toEqual(['Toast']);

    // Coming back to the tab asks again; food must not go on yesterday by mistake
    fixture.componentInstance.ionViewWillEnter();
    await answer(fakeDay([toast], { date: YESTERDAY }));
    await answer(fakeDay([oats]));
    expect(title()).toBe('Today');
    expect(names()).toEqual(['Oats']);
  });

  it('does not stand in for another day that is chosen', async () => {
    await open();
    await answer(fakeDay([oats]));
    await open();
    await noConnection();
    log.show(YESTERDAY);
    fixture.componentInstance.ionViewWillEnter();
    await noConnection(YESTERDAY);
    expect(title()).toBe('Yesterday');
    expect(failure()).toBe("This couldn't be loaded. Check your internet and try again.");
  });

  it('does not hide an error of the API', async () => {
    await open();
    await answer(fakeDay([oats]));
    await open();
    http.expectOne(dayUrl()).flush(null, SERVER_ERROR);
    await settle();
    expect(names()).toEqual([]);
    expect(failure()).toBe('Something went wrong. Please try again.');
  });

  it('is never shown to another user', async () => {
    await open('u1');
    await answer(fakeDay([oats]));
    await open('u2');
    await noConnection();
    expect(names()).toEqual([]);
    expect(failure()).toContain("This couldn't be loaded.");
  });

  it('is removed from the phone when the session ends', async () => {
    await open();
    await answer(fakeDay([oats]));
    expect(onPhone.size).toBe(1);
    spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    TestBed.inject(AuthService).logout();
    http.expectOne('/api/auth/logout').flush(null);
    await settle();
    expect(onPhone.size).toBe(0);
  });

  it('is not needed for the page to work: without storage, or with one that fails', async () => {
    const broken = async () => Promise.reject(new Error('full'));
    for (const storage of [null, { get: broken, set: broken, remove: broken }]) {
      await open('u1', storage);
      await answer(fakeDay([oats]));
      expect(names()).toEqual(['Oats']);
      await open('u1', storage);
      await noConnection();
      expect(failure()).toContain("This couldn't be loaded.");
      goalRequests(http);
      http.verify();
    }
    expect(onPhone.size).toBe(0);
  });
});
