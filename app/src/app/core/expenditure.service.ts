import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, WritableSignal, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Observable, catchError, switchMap, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';
import { localDay } from './local-date';
import { loadError } from './save-error';
import { WeighInsService } from './weigh-ins.service';

/** How far an estimate can be trusted (docs/spec.md, "Expenditure") */
export type EstimateState = 'ON_PAUSE' | 'UPDATING' | 'CONFIDENT';

/** What an estimate can't start without */
export type MissingForEstimate = 'BODY_DATA' | 'WEIGH_IN';

/** A day of the API's expenditure series, not rounded */
export interface ExpenditureDay {
  date: string;
  estimateKcal: number;
  lowKcal: number;
  highKcal: number;
  state: EstimateState;
  /** Null when none of the 7 days before counts */
  energyBalanceKcal: number | null;
}

export interface Expenditure {
  algorithmVersion: string;
  /** Why there are no days yet */
  missing: MissingForEstimate | null;
  /** Every day from the start of the history to today */
  days: ExpenditureDay[];
}

interface UserExpenditure {
  expenditure: WritableSignal<Expenditure | null>;
  /** Why the last load failed */
  error: WritableSignal<string>;
}

/**
 * The estimate the API works out from the weigh-ins and the food log. It is
 * loaded whenever the weigh-ins are: when a page asks for them, after a save,
 * a delete or an import, and when they are brought up to date by themselves.
 * So a page that shows it calls `WeighInsService.refresh`.
 */
@Injectable({ providedIn: 'root' })
export class ExpenditureService {
  private http = inject(HttpClient);
  private authService = inject(AuthService);

  private userId = computed(() => this.authService.currentUser()?.id);

  /** New and empty for each user */
  private own = computed<UserExpenditure>(() => {
    this.userId();
    return { expenditure: signal(null), error: signal('') };
  });

  /** Null until it is loaded */
  readonly expenditure = computed(() => this.own().expenditure());
  /** Why it couldn't be loaded; empty when it could */
  readonly error = computed(() => this.own().error());

  constructor() {
    // Only the latest answer counts: one from before a save or a delete lacks it
    inject(WeighInsService)
      .refreshed.pipe(switchMap(() => this.load()), takeUntilDestroyed())
      .subscribe();
  }

  private load(): Observable<unknown> {
    const { expenditure, error } = this.own();
    error.set('');
    // The end is the device's today, or food planned for later would count
    const params = { to: localDay() };
    return this.http.get<Expenditure>(`${environment.apiUrl}/expenditure`, { params }).pipe(
      tap((answer) => expenditure.set(answer)),
      catchError((err: HttpErrorResponse) => {
        error.set(loadError(err));
        return EMPTY;
      }),
    );
  }
}
