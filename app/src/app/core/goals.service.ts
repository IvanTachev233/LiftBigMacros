import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { EMPTY, Observable, catchError, filter, tap, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';
import { Values } from './nutrition';

export type GoalKind = 'LOSE' | 'MAINTAIN' | 'GAIN';

export interface Goal {
  startsOn: string;
  kind: GoalKind;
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
 * The goal and the targets of the days that were asked for. A request whose
 * user has since signed out or been replaced ends with neither an answer nor
 * an error.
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

  /** Undefined until it is loaded, which is not the same as having no goal */
  on(date: string): DayGoal | undefined {
    return this.days()()[date];
  }

  load(date: string): Observable<DayGoal> {
    const days = this.days();
    const sameUser = () => this.days() === days;
    return this.http.get<DayGoal>(`${this.url}/${date}`).pipe(
      catchError((error: unknown) => (sameUser() ? throwError(() => error) : EMPTY)),
      filter(sameUser),
      tap((day) => days.update((known) => ({ ...known, [date]: day }))),
    );
  }
}
