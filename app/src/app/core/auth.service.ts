import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { AlertController, NavController } from '@ionic/angular';
import {
  AsyncSubject,
  Observable,
  ReplaySubject,
  catchError,
  concat,
  defer,
  finalize,
  map,
  of,
  share,
  tap,
  throwError,
  timeout,
} from 'rxjs';
import { jwtDecode } from 'jwt-decode';
import { environment } from '../../environments/environment';
import { ExportFileService } from './export-file.service';
import { LastDayService } from './last-day.service';
import { PendingEmail } from './pending-email';
import { TokenStore } from './token-store';

export interface User {
  id: string;
  email: string;
}

interface TokenPair {
  access_token: string;
  refresh_token: string;
}

interface SignedIn extends TokenPair {
  user: User;
}

/** What the API signs into the access token; exp is in seconds since the epoch */
interface AccessClaims {
  sub: string;
  email: string;
  exp?: number;
  /** Goes up with each new password, which ends every token with a lower one */
  ver?: number;
}

/** Renew the access token this long before it expires */
const EXPIRY_MARGIN_MS = 30_000;

/**
 * Requests that need a new token wait for a password change, so it can't take
 * forever. Includes renewing the session for it (draft — Ivan to confirm)
 */
const PASSWORD_CHANGED_WITHIN_MS = 15_000;

/** A refresh answered after the session it was for was signed out or replaced */
export class SessionChangedError extends Error {
  constructor() {
    super('The session changed during a refresh');
    this.name = 'SessionChangedError';
  }
}

/** Null for no token, or one that can't be read */
function claimsOf(token: string | null): AccessClaims | null {
  if (!token) return null;
  try {
    return jwtDecode<AccessClaims>(token);
  } catch {
    return null;
  }
}

/** Accounts with an email and a password, and the session */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);
  private tokenStore = inject(TokenStore);
  private pendingEmail = inject(PendingEmail);
  private lastDay = inject(LastDayService);
  private exportFile = inject(ExportFileService);
  private alertController = inject(AlertController);
  private navController = inject(NavController);

  private tokenSignal = signal<string | null>(null);
  private refreshTokenSignal = signal<string | null>(null);
  /** The user as the API last gave it; until then, and after a refresh, the token's */
  private signedInUser = signal<User | null>(null);
  private refreshing: Observable<string> | null = null;
  /** A password change on its way; completes when it has ended, well or not */
  private changingPassword: Observable<never> | null = null;

  private claims = computed(() => claimsOf(this.tokenSignal()));

  readonly currentUser = computed<User | null>(() => {
    const claims = this.claims();
    return this.signedInUser() ?? (claims && { id: claims.sub, email: claims.email });
  });

  private apiUrl = `${environment.apiUrl}/auth`;
  readonly changePasswordUrl = `${environment.apiUrl}/users/me/password`;

  constructor() {
    this.tokenStore.removedInAnotherTab$.pipe(takeUntilDestroyed()).subscribe(() => {
      if (!this.hasSession()) return;
      this.clearSession();
      void this.openLogin();
    });
  }

  /** Loads a session kept from a previous run, before routing starts */
  async restore(): Promise<void> {
    const [accessToken, refreshToken] = await Promise.all([
      this.tokenStore.getAccessToken(),
      this.tokenStore.getRefreshToken(),
    ]);
    // A sign-in while storage was being read is newer than what it holds
    if (this.hasSession() || !refreshToken) return;
    this.hold(accessToken, refreshToken);
  }

  /** Fails with 403 and EMAIL_NOT_VERIFIED while the address is unconfirmed; the API then mails a new code */
  login(email: string, password: string): Observable<unknown> {
    return this.startSession('login', { email, password });
  }

  /** Creates the account and mails a code; verifyEmail then signs in. Answers with the address as the API keeps it */
  register(email: string, password: string): Observable<{ email: string }> {
    return this.http.post<{ email: string }>(`${this.apiUrl}/register`, { email, password });
  }

  /** Confirms the address with the mailed code and signs in */
  verifyEmail(email: string, code: string): Observable<unknown> {
    return this.startSession('verify-email', { email, code });
  }

  resendVerification(email: string): Observable<void> {
    return this.http.post<void>(`${this.apiUrl}/resend-verification`, { email });
  }

  /** Mails a code for a new password; the API answers the same for any address */
  forgotPassword(email: string): Observable<void> {
    return this.http.post<void>(`${this.apiUrl}/forgot-password`, { email });
  }

  /** Sets the new password without signing in */
  resetPassword(email: string, code: string, newPassword: string): Observable<void> {
    return this.http.post<void>(`${this.apiUrl}/reset-password`, { email, code, newPassword });
  }

  private startSession(path: string, body: object): Observable<unknown> {
    return this.http.post<SignedIn>(`${this.apiUrl}/${path}`, body).pipe(
      tap((response) => {
        this.setSession(response.access_token, response.refresh_token, response.user);
        this.pendingEmail.clear();
      }),
    );
  }

  /** After signing in. As the new root, so Ionic drops the account screens and what was typed in them */
  openDashboard() {
    this.navController.setDirection('root', true, 'forward');
    return this.router.navigateByUrl('/dashboard', { replaceUrl: true });
  }

  /**
   * Asks the API for the signed-in user. Until it answers, or if it can't, the
   * user stays as known; a refused session ends in the interceptor
   */
  loadUser(): void {
    this.http.get<User>(`${environment.apiUrl}/users/me`).subscribe({
      next: (user) => {
        // Someone else may have signed in meanwhile
        if (user.id === this.currentUser()?.id) this.signedInUser.set(user);
      },
      error: () => undefined,
    });
  }

  /**
   * Sets a new password for the signed-in user. The API then ends every session
   * and answers with a new one for this device, which takes the old one's place.
   * Until then refresh() waits. Fails with SessionChangedError when the user
   * signed out or changed meanwhile, and as without a connection when there is
   * no answer in time: the password may have been changed all the same
   */
  changePassword(currentPassword: string, newPassword: string): Observable<unknown> {
    return defer(() => {
      const ended = new AsyncSubject<never>();
      this.changingPassword = ended;
      return this.http.post<SignedIn>(this.changePasswordUrl, { currentPassword, newPassword }).pipe(
        timeout({
          first: PASSWORD_CHANGED_WITHIN_MS,
          with: () => throwError(() => new HttpErrorResponse({ status: 0, url: this.changePasswordUrl })),
        }),
        tap((response) => {
          // The user may have signed out meanwhile, or someone else signed in,
          // in another tab too; the session itself may just have been renewed
          this.takeOverStoredSession();
          if (response.user.id !== this.currentUser()?.id) throw new SessionChangedError();
          this.setSession(response.access_token, response.refresh_token, response.user);
        }),
        finalize(() => {
          if (this.changingPassword === ended) this.changingPassword = null;
          ended.complete();
        }),
      );
    });
  }

  /** Revokes the session on the API, best effort, and signs out locally either way */
  logout() {
    this.takeOverStoredSession();
    const refreshToken = this.refreshTokenSignal();
    if (refreshToken) {
      this.http
        .post<void>(`${this.apiUrl}/logout`, { refresh_token: refreshToken })
        .subscribe({ error: () => undefined });
    }
    this.clearSession();
    void this.openLogin();
  }

  /**
   * Deletes the account of the signed-in user for good, with everything in it,
   * and signs out here; the API ends the other sessions. `email` is the
   * account's own address, typed to confirm
   */
  deleteAccount(email: string): Observable<unknown> {
    return defer(() => {
      const userId = this.currentUser()?.id;
      return this.http.delete<void>(`${environment.apiUrl}/users/me`, { body: { email } }).pipe(
        tap(() => {
          // Someone else may have signed in meanwhile, in another tab too
          this.takeOverStoredSession();
          if (!this.hasSession() || this.currentUser()?.id !== userId) return;
          this.clearSession();
          void this.openLogin();
        }),
      );
    });
  }

  isChangingPassword(): boolean {
    return !!this.changingPassword;
  }

  /** True while there is a refresh token, even if the access token has expired */
  hasSession(): boolean {
    return !!this.refreshTokenSignal();
  }

  getToken() {
    return this.tokenSignal();
  }

  /** True when there is no usable access token or it is about to expire */
  accessTokenRunsOut(): boolean {
    const claims = this.claims();
    if (!claims) return true;
    return claims.exp !== undefined && claims.exp * 1000 - Date.now() < EXPIRY_MARGIN_MS;
  }

  /**
   * Swaps the refresh token for a new pair and emits the new access token.
   * Callers at the same time share one call, which completes even if they
   * unsubscribe. Errors pass through; only a 401 ends the session. If the
   * session is signed out or replaced meanwhile, the answer changes nothing
   * and callers get SessionChangedError instead of a token. If another tab
   * has already renewed the session, its pair is used instead of a call.
   *
   * While the password is being changed, callers wait for its new pair: the
   * API may have ended the old one already, and refusing it would end the
   * session here. Only the change itself, which can need a new token to be
   * sent at all, doesn't wait.
   */
  refresh({ forPasswordChange = false } = {}): Observable<string> {
    if (this.changingPassword && !forPasswordChange) return this.refreshAfter(this.changingPassword);
    if (this.refreshing) return this.refreshing;
    if (!this.hasSession()) {
      return throwError(() => new Error('No refresh token'));
    }
    const userId = this.currentUser()?.id;
    if (this.takeOverStoredSession()) {
      // Someone else signed in there: not a token for this user's requests
      if (userId && this.currentUser()?.id !== userId) return throwError(() => new SessionChangedError());
      const token = this.tokenSignal();
      if (token && !this.accessTokenRunsOut()) return of(token);
    }
    const refreshToken = this.refreshTokenSignal();
    const sameSession = () => this.refreshTokenSignal() === refreshToken;
    const flight: Observable<string> = this.http
      .post<TokenPair>(`${this.apiUrl}/refresh`, { refresh_token: refreshToken })
      .pipe(
        map((response) => {
          if (this.refreshing === flight) this.refreshing = null;
          if (!sameSession()) throw new SessionChangedError();
          if (this.newerPasswordStored(response.access_token)) {
            this.takeOverStoredSession();
            return this.tokenSignal()!;
          }
          this.setSession(response.access_token, response.refresh_token);
          return response.access_token;
        }),
        catchError((error: unknown) => {
          if (this.refreshing === flight) this.refreshing = null;
          if (error instanceof HttpErrorResponse && error.status === 401 && sameSession()) {
            // Another tab may have a newer session meanwhile, from a changed password
            if (this.takeOverStoredSession()) return throwError(() => new SessionChangedError());
            void this.endSession();
          }
          return throwError(() => error);
        }),
        share({
          connector: () => new ReplaySubject(1),
          resetOnError: false,
          resetOnComplete: false,
          resetOnRefCountZero: false,
        }),
      );
    this.refreshing = flight;
    return flight;
  }

  /** The token a password change brought, or a refresh as usual when it brought none */
  private refreshAfter(passwordChange: Observable<never>): Observable<string> {
    const userId = this.currentUser()?.id;
    const before = this.tokenSignal();
    return concat(
      passwordChange,
      defer(() => {
        // Not a token for this user's requests
        if (!this.hasSession() || this.currentUser()?.id !== userId) {
          return throwError(() => new SessionChangedError());
        }
        const token = this.tokenSignal();
        return token && token !== before && !this.accessTokenRunsOut() ? of(token) : this.refresh();
      }),
    );
  }

  /**
   * Whether another tab has stored the pair of a password changed since this
   * token was signed. A pair that differs isn't enough: when two tabs refresh
   * at once, the API keeps the pair it gave last, usually the one that arrives last.
   */
  private newerPasswordStored(accessToken: string): boolean {
    const stored = claimsOf(this.tokenStore.readNow().accessToken);
    const own = claimsOf(accessToken);
    return !!stored && !!own && stored.sub === own.sub && (stored.ver ?? 0) > (own.ver ?? 0);
  }

  /**
   * Keeps and stores a new pair. The refresh token is stored first: if the app
   * is closed between the two writes, storage keeps the new refresh token with
   * the previous access token, which a restore can renew; the other way round
   * it would keep the replaced refresh token, which the API takes as reuse and
   * ends the session.
   */
  setSession(accessToken: string, refreshToken: string, user: User | null = null) {
    this.hold(accessToken, refreshToken, user);
    void this.tokenStore.setRefreshToken(refreshToken);
    void this.tokenStore.setAccessToken(accessToken);
  }

  /** Makes this the session in memory; a refresh in flight no longer counts */
  private hold(accessToken: string | null, refreshToken: string | null, user: User | null = null) {
    this.refreshing = null;
    this.tokenSignal.set(accessToken);
    this.refreshTokenSignal.set(refreshToken);
    this.signedInUser.set(user);
  }

  /**
   * Another tab may have renewed the session, and the API ends a session whose
   * replaced refresh token is sent again. So the stored pair, when it is a
   * different one, becomes this tab's. True when it did.
   */
  private takeOverStoredSession(): boolean {
    const { accessToken, refreshToken } = this.tokenStore.readNow();
    if (!refreshToken || refreshToken === this.refreshTokenSignal()) return false;
    this.hold(accessToken, refreshToken);
    return true;
  }

  /** The API ended the session: say so, then open Login */
  private async endSession() {
    this.clearSession();
    try {
      const alert = await this.alertController.create({
        header: 'Your session ended',
        buttons: ['Log in again'],
        backdropDismiss: false,
      });
      await alert.present();
      await alert.onDidDismiss();
    } catch {
      // Login still opens if the alert can't be shown
    }
    await this.openLogin();
  }

  /** Replaces the URL, so Ionic drops the signed-in pages instead of keeping them for whoever is next */
  private openLogin() {
    return this.router.navigate(['/login'], { replaceUrl: true });
  }

  private clearSession() {
    this.hold(null, null);
    this.pendingEmail.clear();
    this.lastDay.clear();
    this.exportFile.clear();
    void this.tokenStore.clear();
  }
}
