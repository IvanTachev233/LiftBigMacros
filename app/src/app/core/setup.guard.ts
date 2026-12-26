import { Injectable, inject } from '@angular/core';
import { CanActivate, Router, UrlTree } from '@angular/router';
import { BodyDataService } from './body-data.service';

/** Opens the setup screen only for a user known to have no body data; the tabs find that out */
@Injectable({
  providedIn: 'root',
})
export class SetupGuard implements CanActivate {
  private bodyData = inject(BodyDataService);
  private router = inject(Router);

  canActivate(): boolean | UrlTree {
    return this.bodyData.missing() ? true : this.router.parseUrl('/dashboard');
  }
}
