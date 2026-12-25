import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map, timeout } from 'rxjs';
import { environment } from '../../environments/environment';

// Without an answer by then the Register screen shows the form (confirmed by
// Ivan, 2026-12-25)
const ANSWER_WITHIN_MS = 10_000;

/** Whether the API takes new accounts */
@Injectable({ providedIn: 'root' })
export class RegistrationService {
  private http = inject(HttpClient);

  /** Asks the API on every call; errors pass through, and no answer in time is one */
  isOpen(): Observable<boolean> {
    return this.http
      .get<{ open: boolean }>(`${environment.apiUrl}/auth/registration`)
      .pipe(
        timeout({ first: ANSWER_WITHIN_MS }),
        map(({ open }) => open !== false),
      );
  }
}
