import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject } from '@angular/core';
import { Observable, forkJoin } from 'rxjs';
import { environment } from '../../environments/environment';
import { LoggedDay } from './food-log.service';
import { localDay } from './local-date';
import { ValueName } from './nutrients';
import { PartialValues } from './nutrition';
import { userResource } from './user-resource';

/** With a value for fewer foods than there are, the amount is "at least" */
export interface ValueSum {
  amount: number;
  /** How many of the foods have a value */
  known: number;
  of: number;
}

/** The sums of one day, or the daily average of a longer period */
export interface Nutrition {
  from: string;
  to: string;
  /** How many days count in it */
  days: number;
  foods: number;
  /** Without those that no food has a value for, which is not 0 */
  values: Partial<Record<ValueName, ValueSum>>;
}

/** The calories and macros of a day with food or a mark */
export interface IntakeDay extends PartialValues {
  date: string;
  partlyLogged: boolean;
}

/** One value of a day with food */
export interface ValueDay extends ValueSum {
  date: string;
  partlyLogged: boolean;
}

/** What the API works out from the food log. The two that the Dashboard shows are kept; a page asks for the rest */
@Injectable({ providedIn: 'root' })
export class NutritionService {
  private http = inject(HttpClient);
  private url = `${environment.apiUrl}/nutrition`;

  private kept = userResource(() => {
    const today = localDay();
    return forkJoin({
      // Not the food planned for later
      intake: this.http.get<IntakeDay[]>(`${this.url}/days`, { params: { to: today } }),
      today: this.period(today, today),
    });
  });

  /** Every day with food or a mark up to today, in date order; null until it is loaded */
  readonly intake = computed(() => this.kept.value()?.intake ?? null);
  /** What was eaten today; null until it is loaded */
  readonly today = computed(() => this.kept.value()?.today ?? null);
  readonly error = this.kept.error;

  refresh() {
    this.kept.refresh();
  }

  period(from: string, to: string): Observable<Nutrition> {
    return this.http.get<Nutrition>(this.url, { params: { from, to } });
  }

  /** Up to a day, in date order */
  valueByDay(value: ValueName, to: string): Observable<ValueDay[]> {
    return this.http.get<ValueDay[]>(`${this.url}/days/${value}`, { params: { to } });
  }

  /** A day with its foods, whichever day Log shows */
  day(date: string): Observable<LoggedDay> {
    return this.http.get<LoggedDay>(`${environment.apiUrl}/days/${date}`);
  }
}
