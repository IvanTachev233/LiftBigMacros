import { Injectable, inject } from '@angular/core';
import { CanActivate, CanActivateChild, Router, UrlTree } from '@angular/router';
import { Observable, map, of, timeout } from 'rxjs';
import { AuthService } from './auth.service';
import { BodyDataService } from './body-data.service';

/** Signing in goes on without the answer after this long (draft — Ivan to confirm) */
const ANSWERED_WITHIN_MS = 5_000;

/**
 * Sends a user without body data to the setup screen, from every page but the
 * account screens. While it isn't known whether there is any the pages open
 * all the same, so that a slow or lost connection keeps nobody out; the next
 * page asks again. Such a page can't show an estimate, as the API has none
 * without body data.
 */
@Injectable({
  providedIn: 'root',
})
export class BodyDataGuard implements CanActivate, CanActivateChild {
  private authService = inject(AuthService);
  private bodyData = inject(BodyDataService);
  private router = inject(Router);

  canActivate(): boolean | UrlTree | Observable<boolean | UrlTree> {
    // The guards of a route all run, also when AuthGuard sends the visitor to Login
    if (!this.authService.hasSession() || this.bodyData.bodyData()) return true;
    if (this.bodyData.missing()) return this.setup();
    // There was a connection just now, and a new user would see Log for a moment
    if (/^\/(login|verify-email)\b/.test(this.router.url)) {
      return this.bodyData.load().pipe(
        timeout({ first: ANSWERED_WITHIN_MS, with: () => of(undefined) }),
        map(() => (this.bodyData.missing() ? this.setup() : true)),
      );
    }
    this.bodyData.check();
    return true;
  }

  canActivateChild() {
    return this.canActivate();
  }

  private setup(): UrlTree {
    return this.router.parseUrl('/setup');
  }
}
