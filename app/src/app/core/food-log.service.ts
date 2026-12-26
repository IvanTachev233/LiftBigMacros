import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, WritableSignal, computed, effect, inject, signal } from '@angular/core';
import { EMPTY, Observable, catchError, defaultIfEmpty, filter, from, map, of, switchMap, tap, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';
import { isUnreachable } from './connection.service';
import { LastDayService } from './last-day.service';
import { localDay } from './local-date';
import { NutrientName, WithNutrients } from './nutrients';
import { PartialValues, Values, sumOf } from './nutrition';

/** An entry as the API answers it */
export interface LogEntry extends PartialValues, WithNutrients {
  id: string;
  date: string;
  /** HH:MM */
  time: string;
  kind: 'FOOD' | 'QUICK_ADD' | 'RECIPE';
  name: string | null;
  foodId: string | null;
  grams: number | null;
  serving: { name: string; grams: number; count: number } | null;
  recipeId: string | null;
  /** The recipe as it was when it was logged; servingCount is null when it was weighed */
  recipe: { servings: number; cookedGrams: number | null; servingCount: number | null } | null;
  /** Of a recipe: the nutrients that are "at least" */
  incompleteNutrients?: NutrientName[];
}

export interface LoggedDay {
  date: string;
  partlyLogged: boolean;
  totals: Values;
  entries: LogEntry[];
}

export interface QuickAdd extends PartialValues {
  name: string | null;
}

export type FoodAmount = { grams: number } | { servingId: string; servingCount: number };

/** Grams only for a recipe with a cooked weight */
export type RecipeAmount = { grams: number } | { servingCount: number };

/** At most one of the three amounts */
export interface EntryChange {
  time?: string;
  grams?: number;
  servingCount?: number;
  quickAdd?: QuickAdd;
}

/** Chosen entries, or all of a day's */
export type CopySource = { entryIds: string[] } | { fromDate: string };

/** A copy as the API answers it */
export interface LogCopy {
  /** For undoing it */
  id: string;
  /** How many entries it made, on all its dates together */
  entries: number;
}

interface When {
  date: string;
  time: string;
}

/** What a save made of a day */
interface DayChange {
  date: string;
  make: (day: LoggedDay) => LoggedDay;
}

interface UserLog {
  loaded: WritableSignal<LoggedDay | null>;
  /** The loaded day is the one kept on the phone, not an answer */
  fromPhone: WritableSignal<boolean>;
  /** Deleted, or waiting for it: an answer from before the delete still has them */
  hidden: WritableSignal<ReadonlySet<string>>;
  /** Every change so far, for answers to requests older than it */
  changes: DayChange[];
  /** How many loads were started, and which of them answered last */
  loads: { started: number; answered: number };
}

/**
 * The food log, one day at a time. After a save or a delete the shown day is
 * right at once; a copy and its undo answer when the shown day has been loaded
 * again. A request whose user has since signed out or been replaced ends with
 * neither an answer nor an error, and so does the loading of a day that is no
 * longer shown.
 */
@Injectable({ providedIn: 'root' })
export class FoodLogService {
  private http = inject(HttpClient);
  private authService = inject(AuthService);
  private lastDay = inject(LastDayService);
  private entriesUrl = `${environment.apiUrl}/log-entries`;
  private copiesUrl = `${environment.apiUrl}/log-copies`;

  private userId = computed(() => this.authService.currentUser()?.id);

  /** New and empty for each user */
  private log = computed<UserLog>(() => {
    this.userId();
    return {
      loaded: signal(null),
      fromPhone: signal(false),
      hidden: signal(new Set<string>()),
      changes: [],
      loads: { started: 0, answered: 0 },
    };
  });

  private shownDate = signal(localDay());
  /** The day shown, YYYY-MM-DD */
  readonly date = this.shownDate.asReadonly();

  /** Null until it is loaded */
  readonly day = computed<LoggedDay | null>(() => {
    const { loaded, hidden } = this.log();
    const day = loaded();
    if (day?.date !== this.date()) return null;
    const entries = day.entries.filter(({ id }) => !hidden().has(id));
    return { ...day, entries, totals: sumOf(entries) };
  });

  /** The shown day is the one kept on the phone, as the API could not be reached */
  readonly fromPhone = computed(() => this.log().fromPhone());

  constructor() {
    // As it is on screen: with what was added, and without what was deleted
    effect(() => {
      const userId = this.userId();
      const day = this.day();
      if (userId && day) this.lastDay.keep(userId, day);
    });
  }

  show(date: string) {
    this.shownDate.set(date);
  }

  /**
   * Loads the shown day; one already on screen stays until the answer. When the
   * API can't be reached, the day kept on the phone stands in for it: for its
   * own date, and for today when the app has just been opened. It is then the
   * shown day.
   */
  load(): Observable<unknown> {
    const date = this.date();
    const { loaded, loads } = this.log();
    const opening = !loaded() && date === localDay();
    const started = ++loads.started;
    const answer = this.http.get<LoggedDay>(this.dayUrl(date)).pipe(
      map((day) => ({ day, fromPhone: false })),
      catchError((error: unknown) => {
        const userId = this.userId();
        if (!isUnreachable(error) || !userId || this.day()) return throwError(() => error);
        return from(this.lastDay.read(userId)).pipe(
          map((day) => {
            if (!day || (day.date !== date && !opening)) throw error;
            return { day, fromPhone: true };
          }),
        );
      }),
    );
    return this.request(
      answer,
      (log, { day, fromPhone }, changes) => {
        log.loads.answered = started;
        log.loaded.set(changes.reduce(changeDay, day));
        log.fromPhone.set(fromPhone);
        this.show(day.date);
      },
      // One from before a copy can answer after the one that has the copies
      () => this.date() === date && started > loads.answered,
    );
  }

  addFood(food: When & { foodId: string } & FoodAmount): Observable<LogEntry> {
    return this.saved(this.http.post<LogEntry>(`${this.entriesUrl}/food`, food));
  }

  addRecipe(recipe: When & { recipeId: string } & RecipeAmount): Observable<LogEntry> {
    return this.saved(this.http.post<LogEntry>(`${this.entriesUrl}/recipe`, recipe));
  }

  quickAdd(entry: When & QuickAdd): Observable<LogEntry> {
    return this.saved(this.http.post<LogEntry>(`${this.entriesUrl}/quick-add`, entry));
  }

  change(id: string, change: EntryChange): Observable<LogEntry> {
    return this.saved(this.http.patch<LogEntry>(`${this.entriesUrl}/${id}`, change)).pipe(
      tap((entry) => {
        const sharesTime = this.day()?.entries.some((other) => other.id !== id && other.time === entry.time);
        // Which of them was added first only the API knows
        if (change.time && sharesTime) this.load().subscribe({ error: () => undefined });
      }),
    );
  }

  /** The shown day, or another */
  markPartlyLogged(partlyLogged: boolean, date = this.date()): Observable<unknown> {
    return this.request(this.http.put(`${this.dayUrl(date)}/partly-logged`, { partlyLogged }), (log) =>
      change(log, { date, make: (day) => ({ ...day, partlyLogged }) }),
    );
  }

  /** Takes an entry off its day before it is deleted */
  hide(id: string) {
    this.log().hidden.update((hidden) => new Set(hidden).add(id));
  }

  /** Puts back an entry that was not deleted after all */
  restore(id: string) {
    this.log().hidden.update((hidden) => new Set([...hidden].filter((other) => other !== id)));
  }

  /** An entry that is already gone counts as deleted */
  delete(id: string): Observable<unknown> {
    return this.request(goneIsDone(this.http.delete<void>(`${this.entriesUrl}/${id}`)), () => this.hide(id));
  }

  /** Adds to the days; all of it or nothing */
  copy(source: CopySource, dates: string[]): Observable<LogCopy> {
    return this.request(
      this.withoutHidden(source).pipe(
        switchMap((left) => this.http.post<LogCopy>(this.copiesUrl, { ...left, dates })),
        switchMap((copy) => this.reloaded(dates, copy)),
      ),
    );
  }

  /** Removes what the copy made. One of which nothing is left counts as undone */
  undoCopy(id: string, dates: string[]): Observable<unknown> {
    const undone = goneIsDone(this.http.delete<void>(`${this.copiesUrl}/${id}`));
    return this.request(undone.pipe(switchMap((answer) => this.reloaded(dates, answer))));
  }

  private dayUrl(date: string): string {
    return `${environment.apiUrl}/days/${date}`;
  }

  /** The API still has the entries that wait to be deleted, and would copy them with their day */
  private withoutHidden(source: CopySource): Observable<CopySource> {
    const { hidden } = this.log();
    if ('entryIds' in source || !hidden().size) return of(source);
    return this.request(this.http.get<LoggedDay>(this.dayUrl(source.fromDate))).pipe(
      map(({ entries }) => {
        const left = entries.filter(({ id }) => !hidden().has(id));
        return left.length === entries.length ? source : { entryIds: left.map(({ id }) => id) };
      }),
    );
  }

  /** Hands the answer on once the shown day is loaded again, if it is one of these; that may fail */
  private reloaded<T>(dates: string[], answer: T): Observable<T> {
    if (!dates.includes(this.date())) return of(answer);
    return this.load().pipe(
      catchError(() => of(null)),
      defaultIfEmpty(null),
      map(() => answer),
    );
  }

  private saved(request: Observable<LogEntry>): Observable<LogEntry> {
    return this.request(request, (log, entry) =>
      change(log, { date: entry.date, make: (day) => withEntry(day, entry) }),
    );
  }

  /** Hands the answer on with the changes made since the request, which it may not have */
  private request<T>(
    request: Observable<T>,
    take: (log: UserLog, answer: T, changes: DayChange[]) => void = () => undefined,
    stillShown = () => true,
  ): Observable<T> {
    const log = this.log();
    const before = log.changes.length;
    const wanted = () => this.log() === log && stillShown();
    return request.pipe(
      catchError((error: unknown) => (wanted() ? throwError(() => error) : EMPTY)),
      filter(wanted),
      tap((answer) => take(log, answer, log.changes.slice(before))),
    );
  }
}

/** For a delete: what is already gone counts as deleted */
function goneIsDone(deleted: Observable<unknown>): Observable<unknown> {
  return deleted.pipe(
    catchError((err: HttpErrorResponse) => (err.status === 404 ? of(null) : throwError(() => err))),
  );
}

function change(log: UserLog, made: DayChange) {
  log.changes.push(made);
  log.loaded.update((day) => day && changeDay(day, made));
}

function changeDay(day: LoggedDay, { date, make }: DayChange): LoggedDay {
  return day.date === date ? make(day) : day;
}

/** In the API's order: by time, and a new entry after those of the same time */
function withEntry(day: LoggedDay, entry: LogEntry): LoggedDay {
  const known = day.entries.some(({ id }) => id === entry.id);
  const entries = known
    ? day.entries.map((other) => (other.id === entry.id ? entry : other))
    : [...day.entries, entry];
  return { ...day, entries: entries.sort((a, b) => a.time.localeCompare(b.time)) };
}
