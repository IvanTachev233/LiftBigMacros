import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject } from '@angular/core';
import { Observable, switchMap, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { EstimateState } from './expenditure.service';
import { FoodLogService } from './food-log.service';
import { GoalKind, WarningLine } from './goal-rules';
import { DayGoal, GoalsService } from './goals.service';
import { localDay } from './local-date';
import { Values } from './nutrition';
import { NutritionService } from './nutrition.service';
import { userResource } from './user-resource';
import { WeighInsService } from './weigh-ins.service';

export type DayState = 'LOGGED' | 'PARTLY_LOGGED' | 'EMPTY';
export type NoSuggestionReason = 'FEW_USABLE_DAYS' | 'ON_PAUSE' | 'NO_CALORIES_LEFT';

export interface Suggestion {
  /** The goal's own, or to maintain once the target weight is reached */
  kind: GoalKind;
  targets: Values;
  /** Only the lines that were not accepted before */
  warnings: { line: WarningLine; message: string }[];
}

/** The check-in of a week from Monday to Sunday, as the API's check-in.ts makes it. Nothing in it is rounded */
export interface CheckIn {
  weekStartsOn: string;
  weekEndsOn: string;
  days: { date: string; state: DayState }[];
  /** Those that are logged, and not partly */
  usableDays: number;
  progress: {
    /** Monday, or the day of the first goal when that is later */
    from: string;
    /** Null without a trend weight before it */
    trendChangeKg: number | null;
    /** Below 0 to lose */
    plannedChangeKg: number;
    averageIntakeKcal: number | null;
    averageTargetKcal: number | null;
    /** Today's; null without a weigh-in */
    expenditure: { estimateKcal: number; state: EstimateState } | null;
  };
  suggestion: Suggestion | null;
  /** All that stands in the way of a suggestion; empty when there is one */
  noSuggestion: { reason: NoSuggestionReason; message: string }[];
}

/** The weekly check-in: whether one waits, and the answer to it */
@Injectable({ providedIn: 'root' })
export class CheckInsService {
  private http = inject(HttpClient);
  private goals = inject(GoalsService);
  private log = inject(FoodLogService);
  private nutrition = inject(NutritionService);
  private weighIns = inject(WeighInsService);

  private resource = userResource(() => this.load());

  /** The one that waits; null without one, and undefined until that is known */
  readonly waiting = computed(() => {
    const answer = this.resource.value();
    return answer ? answer.checkIn : undefined;
  });
  readonly error = this.resource.error;

  private askedOn = '';

  refresh() {
    this.askedOn = localDay();
    this.resource.refresh();
  }

  /** Asks unless it is known already: a new one only comes with a new day */
  ask() {
    if (this.askedOn !== localDay() || this.waiting() === undefined) this.refresh();
  }

  /** Answers once the check-in goes by it too */
  markPartlyLogged(date: string, partlyLogged: boolean): Observable<unknown> {
    return this.resource
      .forUser(this.log.markPartlyLogged(partlyLogged, date).pipe(switchMap(() => this.load())))
      .pipe(
        tap((answer) => {
          this.resource.update(() => answer);
          // The averages and the estimate leave the day out, or take it in again
          this.nutrition.refresh();
          this.weighIns.refresh();
        }),
      );
  }

  /** Takes the suggestion as it was shown: the API refuses it when it has changed since */
  accept({ weekStartsOn }: CheckIn, { kind, targets, warnings }: Suggestion): Observable<DayGoal> {
    const seen = { weekStartsOn, kind, kcal: targets.kcal, warningLines: warnings.map(({ line }) => line) };
    return this.goals.taking(this.http.post<DayGoal>(`${this.url()}/accept`, seen)).pipe(tap(() => this.done()));
  }

  /** Keeps the targets; also how one without a suggestion is done */
  decline({ weekStartsOn }: CheckIn): Observable<unknown> {
    return this.resource
      .forUser(this.http.post<void>(`${this.url()}/decline`, { weekStartsOn }))
      .pipe(tap(() => this.done()));
  }

  private load() {
    return this.http.get<{ checkIn: CheckIn | null }>(this.url());
  }

  private done() {
    this.resource.update(() => ({ checkIn: null }));
  }

  private url() {
    return `${environment.apiUrl}/check-ins/${localDay()}`;
  }
}
