import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { Observable, catchError, of, switchMap, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService, SessionChangedError } from './auth.service';

// The endpoints that need no session: a 401 from login is about the
// password, not the session, and refresh and logout must not trigger a refresh of their own
const SESSION_FREE = [
  'login',
  'register',
  'registration',
  'verify-email',
  'resend-verification',
  'forgot-password',
  'reset-password',
  'refresh',
  'logout',
];

/** Whether a request goes to the API of this build, and to an endpoint that takes the token */
const needsSession = (url: string) =>
  url.startsWith(`${environment.apiUrl}/`) &&
  !SESSION_FREE.some((p) => url.split(/[?#]/)[0] === `${environment.apiUrl}/auth/${p}`);

const isUnauthorized = (error: unknown) => error instanceof HttpErrorResponse && error.status === 401;

/**
 * Adds the access token to requests to the API, and to no other host.
 * Refreshes it shortly before it expires or after a 401 and retries the
 * request once; at most one refresh per request.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const authService = inject(AuthService);
  if (!needsSession(req.url) || !authService.hasSession()) return next(req);

  const withToken = (token: string | null): HttpRequest<unknown> =>
    token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;
  const token = authService.getToken();
  const userId = authService.currentUser()?.id;
  const forPasswordChange = req.url === authService.changePasswordUrl;
  const refresh = () => authService.refresh({ forPasswordChange });

  if (authService.accessTokenRunsOut()) {
    return refresh().pipe(
      // Offline or a server error: try with the token we have
      catchError((error: unknown) =>
        isUnauthorized(error) || error instanceof SessionChangedError ? throwError(() => error) : of(token),
      ),
      switchMap((t) => next(withToken(t))),
    );
  }

  return next(withToken(token)).pipe(
    catchError((error: unknown) => {
      // Nor for someone else who has signed in: it would be saved to their account
      const sameUser = authService.currentUser()?.id === userId;
      if (!isUnauthorized(error) || !authService.hasSession() || !sameUser) {
        return throwError(() => error);
      }
      // Another request may have refreshed the token while this one was out
      const latest = authService.getToken();
      // but a password change on its way may have ended that one too, and refresh() waits for it
      const latestCounts = latest !== token && (forPasswordChange || !authService.isChangingPassword());
      const newToken: Observable<string | null> = latestCounts ? of(latest) : refresh();
      return newToken.pipe(
        // Signed out or signed in again meanwhile: this request stays unauthorized
        catchError((refreshError: unknown) =>
          throwError(() => (refreshError instanceof SessionChangedError ? error : refreshError)),
        ),
        switchMap((t) => next(withToken(t))),
      );
    }),
  );
};
