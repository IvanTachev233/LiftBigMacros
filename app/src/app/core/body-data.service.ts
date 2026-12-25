import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, WritableSignal, computed, inject, signal } from '@angular/core';
import { NavController } from '@ionic/angular';
import { EMPTY, Observable, catchError, filter, map, of, tap, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';
import { loadError } from './save-error';

export type Sex = 'MALE' | 'FEMALE';

export type ActivityLevel =
  | 'MOSTLY_SITTING'
  | 'LIGHTLY_ACTIVE'
  | 'MODERATELY_ACTIVE'
  | 'VERY_ACTIVE'
  | 'EXTREMELY_ACTIVE';

/** What the starting estimate is worked out from, with the first weigh-in (ADR 0006) */
export interface BodyData {
  sex: Sex;
  yearOfBirth: number;
  heightCm: number;
  activityLevel: ActivityLevel;
}

interface UserBodyData {
  /** Null when the user has none; undefined while that isn't known */
  bodyData: WritableSignal<BodyData | null | undefined>;
  /** Why the last load failed */
  error: WritableSignal<string>;
}

/**
 * The user's body data. Only the API's own answer that there is none counts as
 * missing: without a connection, or after any other failure, it isn't known. A
 * save whose user has since signed out or been replaced ends with neither an
 * answer nor an error.
 */
@Injectable({ providedIn: 'root' })
export class BodyDataService {
  private http = inject(HttpClient);
  private navController = inject(NavController);
  private authService = inject(AuthService);
  private url = `${environment.apiUrl}/users/me/body-data`;

  private userId = computed(() => this.authService.currentUser()?.id);

  /** New and empty for each user */
  private own = computed<UserBodyData>(() => {
    this.userId();
    return { bodyData: signal(undefined), error: signal('') };
  });

  /** Null when the user has none; undefined while that isn't known */
  readonly bodyData = computed(() => this.own().bodyData());
  readonly missing = computed(() => this.bodyData() === null);
  /** Why it couldn't be loaded; empty when it could */
  readonly error = computed(() => this.own().error());

  /** Asks the API. Emits once when that has ended, well or not */
  load(): Observable<unknown> {
    const { bodyData, error } = this.own();
    error.set('');
    return this.http.get<BodyData>(this.url).pipe(
      catchError((err: HttpErrorResponse) => {
        if (err.status === 404) return of(null);
        error.set(loadError(err));
        return of(undefined);
      }),
      tap((answer) => {
        // What was saved meanwhile is newer than an answer that there is none
        if (answer !== undefined) bodyData.update((known) => known ?? answer);
      }),
      map(() => undefined),
    );
  }

  /** Asks the API while the app goes on, and opens the setup screen when there is none */
  check() {
    this.load().subscribe(() => {
      if (this.missing()) void this.navController.navigateRoot('/setup');
    });
  }

  /** Saves all of it, in place of what the user had */
  save(data: BodyData): Observable<BodyData> {
    const own = this.own();
    const sameUser = () => this.own() === own;
    return this.http.put<BodyData>(this.url, data).pipe(
      catchError((error: unknown) => (sameUser() ? throwError(() => error) : EMPTY)),
      filter(sameUser),
      tap((saved) => own.bodyData.set(saved)),
    );
  }
}
