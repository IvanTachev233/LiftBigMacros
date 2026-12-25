import { TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { fakeDay, fakeEntry, fakeQuickAdd, logProviders, NO_CONTENT, NOT_FOUND, SERVER_ERROR } from '../pages/log/log.testing';
import { AuthService } from './auth.service';
import { clearStoredSession, fakeToken } from './auth.testing';
import { CopySource, FoodLogService, LogEntry } from './food-log.service';

describe('FoodLogService', () => {
  let log: FoodLogService;
  let auth: AuthService;
  let http: HttpTestingController;
  const today = '2026-12-25';
  const dayUrl = (date = today) => `/api/days/${date}`;
  const entryUrl = (id: string) => `/api/log-entries/${id}`;
  const breakfast = fakeEntry({ id: 'a', time: '08:00', kcal: 100, proteinG: 10, fatG: 1, carbsG: 5 });
  const lunch = fakeEntry({ id: 'b', time: '12:30', kcal: 200.4, proteinG: 20, fatG: 2, carbsG: 10 });
  const ids = () => log.day()?.entries.map(({ id }) => id);
  const kcal = () => log.day()?.totals.kcal;

  const load = (...entries: LogEntry[]) => {
    log.load().subscribe();
    http.expectOne(dayUrl()).flush(fakeDay(entries));
  };
  const add = (entry: LogEntry) => {
    log.addFood({ date: entry.date, time: entry.time, foodId: 'f1', grams: 150 }).subscribe();
    http.expectOne('/api/log-entries/food').flush(entry);
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: logProviders });
    log = TestBed.inject(FoodLogService);
    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
    auth.setSession(fakeToken({ id: 'u1' }), 'r1');
    log.show(today);
  });

  afterEach(() => {
    http.verify();
    clearStoredSession();
  });

  it('has no day until it is loaded, then its entries and totals', () => {
    expect(log.day()).toBeNull();
    load(breakfast, lunch);
    expect(ids()).toEqual(['a', 'b']);
    expect(log.day()!.totals).toEqual({ kcal: 300.4, proteinG: 30, fatG: 3, carbsG: 15 });
  });

  it('drops the answer for a day that is no longer shown, and its error', () => {
    const told = jasmine.createSpy('told');
    log.load().subscribe({ next: told, error: told });
    log.show('2026-12-24');
    log.load().subscribe({ next: told, error: told });
    log.show('2026-12-23');
    http.expectOne(dayUrl()).flush(fakeDay([breakfast]));
    http.expectOne(dayUrl('2026-12-24')).flush({}, SERVER_ERROR);
    expect(log.day()).toBeNull();
    expect(told).not.toHaveBeenCalled();
  });

  it('drops the answer for another user, and keeps nothing of the first', () => {
    load(breakfast);
    log.load().subscribe();
    auth.setSession(fakeToken({ id: 'u2' }), 'r2');
    expect(log.day()).toBeNull();
    http.expectOne(dayUrl()).flush(fakeDay([breakfast]));
    expect(log.day()).toBeNull();
  });

  it('puts a new entry in at its time, after those of the same time', () => {
    load(breakfast, lunch);
    add(fakeEntry({ id: 'c', time: '08:00', kcal: 50 }));
    expect(ids()).toEqual(['a', 'c', 'b']);
    expect(kcal()).toBe(350.4);
  });

  it('sends a food by grams or by servings, and a quick add', () => {
    load();
    const at = { date: today, time: '09:00' };
    log.addFood({ ...at, foodId: 'f1', servingId: 's1', servingCount: 2 }).subscribe();
    const food = http.expectOne({ method: 'POST', url: '/api/log-entries/food' });
    expect(food.request.body).toEqual({ ...at, foodId: 'f1', servingId: 's1', servingCount: 2 });
    food.flush(breakfast);
    const values = { name: null, kcal: 300, proteinG: null, fatG: 2, carbsG: null };
    log.quickAdd({ ...at, ...values }).subscribe();
    const quick = http.expectOne({ method: 'POST', url: '/api/log-entries/quick-add' });
    expect(quick.request.body).toEqual({ ...at, ...values });
    quick.flush(fakeQuickAdd(values));
    expect(ids()).toEqual(['a', 'q1']);
    expect(log.day()!.totals).toEqual({ kcal: 400, proteinG: 10, fatG: 3, carbsG: 5 });
  });

  it('leaves the shown day alone when an entry was added to another', () => {
    load(breakfast);
    add(fakeEntry({ id: 'c', date: '2026-12-24' }));
    expect(ids()).toEqual(['a']);
  });

  it('keeps an entry added while the day was loading, once', () => {
    for (const answer of [[breakfast], [breakfast, lunch]]) {
      log.load().subscribe();
      add(lunch);
      http.expectOne(dayUrl()).flush(fakeDay(answer));
      expect(ids()).toEqual(['a', 'b']);
    }
  });

  it('changes an entry, and moves it when its time changed', () => {
    load(breakfast, lunch);
    log.change('a', { time: '13:00', grams: 80 }).subscribe();
    const req = http.expectOne({ method: 'PATCH', url: entryUrl('a') });
    expect(req.request.body).toEqual({ time: '13:00', grams: 80 });
    req.flush({ ...breakfast, time: '13:00', grams: 80, kcal: 80 });
    expect(ids()).toEqual(['b', 'a']);
    expect(kcal()).toBe(280.4);
  });

  it('asks the API for the order of an entry moved to the time of another', () => {
    load(breakfast, lunch);
    log.change('b', { time: '08:00' }).subscribe();
    http.expectOne(entryUrl('b')).flush({ ...lunch, time: '08:00' });
    http.expectOne(dayUrl()).flush(fakeDay([{ ...lunch, time: '08:00' }, breakfast]));
    expect(ids()).toEqual(['b', 'a']);
  });

  it('hides an entry waiting to be deleted, also after a reload and on coming back to its day', () => {
    load(breakfast, lunch);
    log.hide('a');
    expect(ids()).toEqual(['b']);
    expect(kcal()).toBe(200.4);
    load(breakfast, lunch);
    expect(ids()).toEqual(['b']);
    log.show('2026-12-24');
    log.show(today);
    load(breakfast, lunch);
    expect(ids()).toEqual(['b']);
    log.restore('a');
    expect(ids()).toEqual(['a', 'b']);
  });

  it('counts a delete as done when the entry was already gone, and passes on another failure', () => {
    const heard: string[] = [];
    const remove = () =>
      log.delete('a').subscribe({ next: () => heard.push('deleted'), error: () => heard.push('failed') });
    remove();
    http.expectOne({ method: 'DELETE', url: entryUrl('a') }).flush(null, NO_CONTENT);
    remove();
    http.expectOne(entryUrl('a')).flush({}, NOT_FOUND);
    remove();
    http.expectOne(entryUrl('a')).flush({}, SERVER_ERROR);
    expect(heard).toEqual(['deleted', 'deleted', 'failed']);
  });

  it('marks the day, also when it was marked while loading', () => {
    load();
    log.load().subscribe();
    log.markPartlyLogged(true).subscribe();
    const req = http.expectOne({ method: 'PUT', url: `${dayUrl()}/partly-logged` });
    expect(req.request.body).toEqual({ partlyLogged: true });
    req.flush({ date: today, partlyLogged: true });
    expect(log.day()!.partlyLogged).toBeTrue();
    http.expectOne(dayUrl()).flush(fakeDay());
    expect(log.day()!.partlyLogged).toBeTrue();
  });

  describe('copying', () => {
    const copiesUrl = '/api/log-copies';
    const tomorrow = '2026-12-26';
    const copied = { id: 'c1', entries: 1 };
    let heard: unknown[];
    const copy = (source: CopySource, ...dates: string[]) =>
      log.copy(source, dates).subscribe({ next: (made) => heard.push(made), error: () => heard.push('failed') });
    const undo = (...dates: string[]) =>
      log.undoCopy('c1', dates).subscribe({ next: () => heard.push('undone'), error: () => heard.push('failed') });
    const post = () => http.expectOne({ method: 'POST', url: copiesUrl });
    const remove = () => http.expectOne({ method: 'DELETE', url: `${copiesUrl}/c1` });

    beforeEach(() => (heard = []));

    it('sends the chosen entries, or the day, with the dates', () => {
      load(breakfast);
      copy({ entryIds: ['a'] }, tomorrow, '2026-12-27');
      let req = post();
      expect(req.request.body).toEqual({ entryIds: ['a'], dates: [tomorrow, '2026-12-27'] });
      req.flush({ id: 'c1', entries: 2 });
      copy({ fromDate: today }, tomorrow);
      req = post();
      expect(req.request.body).toEqual({ fromDate: today, dates: [tomorrow] });
      req.flush(copied);
      expect(heard).toEqual([{ id: 'c1', entries: 2 }, copied]);
      expect(ids()).toEqual(['a']);
    });

    it('answers once the shown day has its copies', () => {
      load(breakfast);
      copy({ entryIds: ['a'] }, today, tomorrow);
      post().flush(copied);
      expect(heard).toEqual([]);
      http.expectOne(dayUrl()).flush(fakeDay([breakfast, { ...breakfast, id: 'a2' }]));
      expect(ids()).toEqual(['a', 'a2']);
      expect(heard).toEqual([copied]);
    });

    it('is made all the same when the day could not be loaded again, or is no longer shown', () => {
      load(breakfast);
      copy({ entryIds: ['a'] }, today);
      post().flush(copied);
      http.expectOne(dayUrl()).flush({}, SERVER_ERROR);
      copy({ entryIds: ['a'] }, today);
      post().flush(copied);
      log.show(tomorrow);
      http.expectOne(dayUrl()).flush(fakeDay([breakfast]));
      expect(heard).toEqual([copied, copied]);
    });

    it('keeps the copies when an answer from before them comes last', () => {
      load(breakfast);
      log.load().subscribe();
      const older = http.expectOne(dayUrl());
      copy({ entryIds: ['a'] }, today);
      post().flush(copied);
      http.expectOne(dayUrl()).flush(fakeDay([breakfast, { ...breakfast, id: 'a2' }]));
      older.flush(fakeDay([breakfast]));
      expect(ids()).toEqual(['a', 'a2']);
    });

    it('leaves out what waits to be deleted, which the API still has', () => {
      load(breakfast, lunch);
      log.hide('a');
      copy({ fromDate: today }, tomorrow);
      http.expectOne(dayUrl()).flush(fakeDay([breakfast, lunch]));
      const req = post();
      expect(req.request.body).toEqual({ entryIds: ['b'], dates: [tomorrow] });
      req.flush(copied);
      // Another day has nothing that is hidden
      copy({ fromDate: '2026-12-24' }, tomorrow);
      http.expectOne(dayUrl('2026-12-24')).flush(fakeDay([fakeEntry({ id: 'z' })], { date: '2026-12-24' }));
      const whole = post();
      expect(whole.request.body).toEqual({ fromDate: '2026-12-24', dates: [tomorrow] });
      whole.flush(copied);
    });

    it('sends nothing for the next user when the session changed on the way', () => {
      load(breakfast);
      log.hide('a');
      copy({ fromDate: today }, tomorrow);
      auth.setSession(fakeToken({ id: 'u2' }), 'r2');
      http.expectOne(dayUrl()).flush(fakeDay([breakfast]));
      http.expectNone(copiesUrl);
      expect(heard).toEqual([]);
    });

    it('is undone by its id, and takes the copies off the shown day', () => {
      load(breakfast, { ...breakfast, id: 'a2' });
      undo(today);
      remove().flush(null, NO_CONTENT);
      http.expectOne(dayUrl()).flush(fakeDay([breakfast]));
      expect(ids()).toEqual(['a']);
      undo(tomorrow);
      remove().flush({}, NOT_FOUND);
      undo(tomorrow);
      remove().flush({}, SERVER_ERROR);
      expect(heard).toEqual(['undone', 'undone', 'failed']);
    });
  });
});
