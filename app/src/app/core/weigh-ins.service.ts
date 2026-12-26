import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, WritableSignal, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AsyncSubject,
  EMPTY,
  Observable,
  Subject,
  catchError,
  concat,
  defer,
  filter,
  finalize,
  forkJoin,
  fromEvent,
  of,
  switchMap,
  tap,
  throwError,
} from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';
import { ConnectionService } from './connection.service';
import { localDay } from './local-date';
import { loadError } from './save-error';

/** One a day at most, so its date names it */
export interface WeighIn {
  date: string;
  weightKg: number;
}

/** A day of the API's weight series, which starts with the first weigh-in, so each has a trend weight */
export interface TrendDay {
  date: string;
  trendWeightKg: number;
}

interface UserWeighIns {
  weighIns: WritableSignal<WeighIn[] | null>;
  trend: WritableSignal<TrendDay[] | null>;
  /** Deleted, or waiting for it, by date */
  hidden: WritableSignal<ReadonlyMap<string, WeighIn>>;
  /** Why the last load failed */
  error: WritableSignal<string>;
  /** The latest save or delete of each day that has one on its way; completes when it has ended */
  onTheWay: Map<string, Observable<never>>;
}

/**
 * The user's weigh-ins and the trend weight the API works out from them. After
 * a save or a delete the weigh-ins are right at once, and the trend is loaded
 * again. Once something has asked for them they are kept up to date: when the
 * app comes back to the front, the connection is back or someone else signs
 * in. A save or delete whose user has since signed out or been replaced ends
 * with neither an answer nor an error.
 */
@Injectable({ providedIn: 'root' })
export class WeighInsService {
  private http = inject(HttpClient);
  private authService = inject(AuthService);

  private userId = computed(() => this.authService.currentUser()?.id);

  /** New and empty for each user */
  private own = computed<UserWeighIns>(() => {
    this.userId();
    return {
      weighIns: signal(null),
      trend: signal(null),
      hidden: signal(new Map()),
      error: signal(''),
      onTheWay: new Map(),
    };
  });

  /** In date order; null until they are loaded */
  readonly weighIns = computed(() => {
    const { weighIns, hidden } = this.own();
    return weighIns()?.filter(({ date }) => !hidden().has(date)) ?? null;
  });
  /** Every day from the first weigh-in to today; null until it is loaded */
  readonly trend = computed(() => this.own().trend());
  /** Why they couldn't be loaded; empty when they could */
  readonly error = computed(() => this.own().error());

  private asked = false;
  private refreshes = new Subject<void>();
  /** Whenever they are loaded or loaded again, for what else the API works out from them */
  readonly refreshed = this.refreshes.asObservable();

  constructor() {
    // Only the latest answer counts: one from before a save or a delete lacks it
    this.refreshes.pipe(switchMap(() => this.load()), takeUntilDestroyed()).subscribe();

    fromEvent(document, 'visibilitychange')
      .pipe(
        filter(() => document.visibilityState === 'visible'),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.refreshAsked());

    const { offline } = inject(ConnectionService);
    let wasOffline = offline();
    effect(() => {
      const back = wasOffline && !offline();
      wasOffline = offline();
      if (back) untracked(() => this.refreshAsked());
    });

    let loadedFor = this.userId();
    effect(() => {
      const userId = this.userId();
      if (userId === loadedFor) return;
      loadedFor = userId;
      if (userId) untracked(() => this.refreshAsked());
      else this.asked = false;
    });
  }

  refresh() {
    this.asked = true;
    this.refreshes.next();
  }

  private refreshAsked() {
    if (this.asked && this.userId()) this.refresh();
  }

  private load(): Observable<unknown> {
    const own = this.own();
    own.error.set('');
    return forkJoin({
      weighIns: this.http.get<WeighIn[]>(`${environment.apiUrl}/weigh-ins`),
      // No start, as the API refuses one too far back. The end is the device's
      // today, or a weigh-in mistyped far ahead would stretch the series to it
      trend: this.http.get<TrendDay[]>(`${environment.apiUrl}/weight-series`, { params: { to: localDay() } }),
    }).pipe(
      tap(({ weighIns, trend }) => {
        own.weighIns.set(weighIns);
        own.trend.set(trend);
      }),
      catchError((err: HttpErrorResponse) => {
        own.error.set(loadError(err));
        return EMPTY;
      }),
    );
  }

  /** Saves the day's weigh-in, in place of the one it had */
  save(weighIn: WeighIn): Observable<WeighIn> {
    const { date, weightKg } = weighIn;
    return this.inTurn(date, () =>
      this.request(this.http.put<WeighIn>(this.url(date), { weightKg }), ({ weighIns }, saved) => {
        weighIns.update((list) => list && withWeighIn(list, saved));
        // A delete of the day's old one that still waits would take this one
        this.show(date);
      }),
    );
  }

  /** Takes a weigh-in out before it is deleted */
  hide(weighIn: WeighIn) {
    this.own().hidden.update((hidden) => new Map(hidden).set(weighIn.date, weighIn));
  }

  /** Puts back a weigh-in that was not deleted after all */
  restore(weighIn: WeighIn) {
    if (this.isHidden(weighIn)) this.show(weighIn.date);
  }

  /**
   * Deletes a weigh-in that was hidden. When its day has been given another
   * since, that one stays. One that is already gone counts as deleted.
   */
  delete(weighIn: WeighIn): Observable<unknown> {
    const { date } = weighIn;
    return this.inTurn(date, () => {
      if (!this.isHidden(weighIn)) return of(null);
      const deleted = this.http
        .delete<unknown>(this.url(date))
        .pipe(catchError((err: HttpErrorResponse) => (err.status === 404 ? of(null) : throwError(() => err))));
      return this.request<unknown>(deleted, ({ weighIns }) => {
        weighIns.update((list) => list && list.filter((other) => other.date !== date));
        this.restore(weighIn);
      });
    });
  }

  private isHidden(weighIn: WeighIn): boolean {
    return this.own().hidden().get(weighIn.date) === weighIn;
  }

  private show(date: string) {
    this.own().hidden.update((hidden) => new Map([...hidden].filter(([other]) => other !== date)));
  }

  private url(date: string): string {
    return `${environment.apiUrl}/weigh-ins/${date}`;
  }

  /**
   * After the save or delete of that day that is on its way: a day has one
   * weigh-in and no id, so the API can't tell which of two came last. Not for
   * someone else who has signed in by then.
   */
  private inTurn<T>(date: string, request: () => Observable<T>): Observable<T> {
    const own = this.own();
    const { onTheWay } = own;
    return defer(() => {
      const before = onTheWay.get(date) ?? EMPTY;
      const ended = new AsyncSubject<never>();
      onTheWay.set(date, ended);
      return concat(
        before,
        defer(() => (this.own() === own ? request() : EMPTY)),
      ).pipe(
        finalize(() => {
          if (onTheWay.get(date) === ended) onTheWay.delete(date);
          ended.complete();
        }),
      );
    });
  }

  /** Takes over what a save or a delete changed, then loads the trend that comes of it */
  private request<T>(request: Observable<T>, take: (own: UserWeighIns, answer: T) => void): Observable<T> {
    const own = this.own();
    const sameUser = () => this.own() === own;
    return request.pipe(
      catchError((error: unknown) => (sameUser() ? throwError(() => error) : EMPTY)),
      filter(sameUser),
      tap((answer) => {
        take(own, answer);
        this.refresh();
      }),
    );
  }
}

function withWeighIn(list: WeighIn[], weighIn: WeighIn): WeighIn[] {
  const others = list.filter(({ date }) => date !== weighIn.date);
  return [...others, weighIn].sort((a, b) => a.date.localeCompare(b.date));
}
