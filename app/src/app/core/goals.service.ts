import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  EMPTY,
  Observable,
  Subject,
  catchError,
  concat,
  filter,
  forkJoin,
  ignoreElements,
  map,
  of,
  switchMap,
  tap,
  throwError,
} from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';
import { GoalKind, MacroStyle } from './goal-rules';
import { localDay } from './local-date';
import { Values } from './nutrition';
import { loadError } from './save-error';

/** What the user chose */
export interface GoalChoice {
  kind: GoalKind;
  /** Null when maintaining without one, as at goals from before it was asked */
  targetWeightKg: number | null;
  /** Null when maintaining */
  speedKgPerWeek: number | null;
  macroStyle: MacroStyle;
  /** The two of the custom style; null for the others */
  proteinGPerKg: number | null;
  fatPercent: number | null;
}

/** The goal of a day */
export interface Goal extends GoalChoice {
  /** The day these figures hold from */
  startsOn: string;
  /** The day the goal was set; earlier than the other once it was edited */
  since: string;
}

/** A goal from the day it was set, with the figures it has now or had last */
export interface SetGoal extends GoalChoice {
  since: string;
  /** Null for the one that holds */
  endsOn: string | null;
}

/** The calories and macros to eat on a day */
export interface Targets extends Values {
  startsOn: string;
}

/** What holds on a day; each is null before the first */
export interface DayGoal {
  goal: Goal | null;
  targets: Targets | null;
}

/**
 * The goals the user has set, and the goal and the targets of the days that
 * were asked for. A request whose user has since signed out or been replaced
 * ends with neither an answer nor an error.
 */
@Injectable({ providedIn: 'root' })
export class GoalsService {
  private http = inject(HttpClient);
  private authService = inject(AuthService);
  private url = `${environment.apiUrl}/goals`;

  private userId = computed(() => this.authService.currentUser()?.id);
  /** New and empty for each user */
  private days = computed(() => {
    this.userId();
    return signal<Record<string, DayGoal>>({});
  });
  private set = computed(() => {
    this.userId();
    return { goals: signal<SetGoal[] | null>(null), error: signal('') };
  });
  private refreshes = new Subject<void>();

  /** Every goal the user has set, the newest first; null until they are loaded */
  readonly all = computed(() => this.set().goals());
  /** Why they couldn't be loaded; empty when they could */
  readonly error = computed(() => this.set().error());

  constructor() {
    // Only the latest answer counts: one from before a goal was saved lacks it
    this.refreshes
      .pipe(
        switchMap(() => this.loadAll()),
        takeUntilDestroyed(),
      )
      .subscribe();
  }

  /** Undefined until it is loaded, which is not the same as having no goal */
  on(date: string): DayGoal | undefined {
    return this.days()()[date];
  }

  load(date: string): Observable<DayGoal> {
    const days = this.days();
    return this.forUser(this.http.get<DayGoal>(`${this.url}/${date}`)).pipe(
      tap((day) => days.update((known) => ({ ...known, [date]: day }))),
    );
  }

  /** Loads every goal, and what holds today */
  refresh() {
    this.refreshes.next();
  }

  private loadAll(): Observable<unknown> {
    const { goals, error } = this.set();
    error.set('');
    return forkJoin([this.forUser(this.http.get<SetGoal[]>(this.url)), this.load(localDay())]).pipe(
      tap(([all]) => goals.set(all)),
      catchError((err: HttpErrorResponse) => {
        error.set(loadError(err));
        return EMPTY;
      }),
    );
  }

  /** From today on: as a new goal, or as a change to the one that holds. Answers once `all` has it too */
  save(choice: GoalChoice, { edited }: { edited: boolean }): Observable<DayGoal> {
    return this.taking(this.http.put<DayGoal>(`${this.url}/${localDay()}`, { ...choice, edited }));
  }

  /** Takes over the goal and the targets that a request answers, which hold from today on */
  taking(request: Observable<DayGoal>): Observable<DayGoal> {
    const today = localDay();
    const days = this.days();
    return this.forUser(request).pipe(
      map(({ goal, targets }) => ({ goal, targets })),
      tap((day) => {
        // The days after today have it too, and are asked for again
        days.update((known) => {
          const kept: Record<string, DayGoal> = { [today]: day };
          for (const date of Object.keys(known)) if (date < today) kept[date] = known[date];
          return kept;
        });
      }),
      switchMap((day) => this.forUser(concat(this.loadAll().pipe(ignoreElements()), of(day)))),
      tap(() => {
        // It is saved all the same. Without the list, the old one would be out of date
        const { goals, error } = this.set();
        if (error()) goals.set(null);
      }),
    );
  }

  private forUser<T>(request: Observable<T>): Observable<T> {
    const days = this.days();
    const sameUser = () => this.days() === days;
    return request.pipe(
      catchError((error: unknown) => (sameUser() ? throwError(() => error) : EMPTY)),
      filter(sameUser),
    );
  }
}
