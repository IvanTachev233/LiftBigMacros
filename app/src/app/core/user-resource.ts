import { HttpErrorResponse } from '@angular/common/http';
import { Signal, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Observable, Subject, catchError, filter, switchMap, tap, throwError } from 'rxjs';
import { AuthService } from './auth.service';
import { loadError } from './save-error';

export interface UserResource<T> {
  /** Null until it is loaded */
  readonly value: Signal<T | null>;
  /** Why it couldn't be loaded; empty when it could */
  readonly error: Signal<string>;
  /** What is there stays until the answer */
  refresh(): void;
  /** Takes over what a save made of it */
  update(change: (value: T) => T): void;
  /** Ends with neither an answer nor an error once its user has signed out or been replaced */
  forUser<A>(request: Observable<A>): Observable<A>;
}

/** Something the API has for the user, new and empty for each. Only in an injection context */
export function userResource<T>(load: () => Observable<T>): UserResource<T> {
  const authService = inject(AuthService);
  const userId = computed(() => authService.currentUser()?.id);
  const own = computed(() => {
    userId();
    return { value: signal<T | null>(null), error: signal('') };
  });
  const refreshes = new Subject<void>();

  const forUser = <A>(request: Observable<A>): Observable<A> => {
    const mine = own();
    const sameUser = () => own() === mine;
    return request.pipe(
      catchError((error: unknown) => (sameUser() ? throwError(() => error) : EMPTY)),
      filter(sameUser),
    );
  };

  // Only the latest answer counts: one from before a save lacks it
  refreshes
    .pipe(
      switchMap(() => {
        const { value, error } = own();
        error.set('');
        return forUser(load()).pipe(
          tap((answer) => value.set(answer)),
          catchError((err: HttpErrorResponse) => {
            error.set(loadError(err));
            return EMPTY;
          }),
        );
      }),
      takeUntilDestroyed(),
    )
    .subscribe();

  return {
    value: computed(() => own().value()),
    error: computed(() => own().error()),
    refresh: () => refreshes.next(),
    update: (change) => own().value.update((value) => (value === null ? null : change(value))),
    forUser,
  };
}
