import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { userResource } from './user-resource';

/** A group of cards in its order; what the ids stand for is in pages/dashboard */
export interface SavedGroup {
  id: string;
  cards: string[];
}

interface Saved {
  /** Null while the user has the default */
  groups: SavedGroup[] | null;
}

/** The order the user gave the Dashboard's cards */
@Injectable({ providedIn: 'root' })
export class DashboardService {
  private http = inject(HttpClient);
  private url = `${environment.apiUrl}/dashboard`;
  private saved = userResource(() => this.http.get<Saved>(this.url));

  readonly loaded = computed(() => !!this.saved.value());
  /** Null while it isn't loaded, and while the user has the default */
  readonly groups = computed(() => this.saved.value()?.groups ?? null);
  readonly error = this.saved.error;

  refresh() {
    this.saved.refresh();
  }

  save(groups: SavedGroup[]): Observable<unknown> {
    return this.saved
      .forUser(this.http.put<Saved>(this.url, { groups }))
      .pipe(tap((saved) => this.saved.update(() => saved)));
  }

  /** Back to the default, which can change with the app */
  reset(): Observable<unknown> {
    return this.saved
      .forUser(this.http.delete(this.url))
      .pipe(tap(() => this.saved.update(() => ({ groups: null }))));
  }
}
