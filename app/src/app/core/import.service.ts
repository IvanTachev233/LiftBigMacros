import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { EMPTY, Observable, catchError, filter, tap, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';
import { saveError } from './save-error';
import { WeighInsService } from './weigh-ins.service';

/** The limit of the API's export-upload.ts. Change both together */
export const MAX_EXPORT_MB = 10;

/** How the days count that the export has no partly-logged mark for */
export type UnmarkedDays = 'FULLY_LOGGED' | 'PARTLY_LOGGED';

/** What an import did with the weigh-ins, or with the days of food */
export interface ImportCounts {
  added: number;
  updated: number;
  unchanged: number;
  /** Not taken from the file, as the user entered their own here */
  kept: number;
  leftOut: { date: string; reason: string }[];
}

export interface HistoryImport {
  weighIns: ImportCounts;
  days: ImportCounts;
}

/** What an import did with the foods and recipes, by name */
export interface FoodImport {
  added: string[];
  /** Those of `added` that are recipes the user never weighed */
  weightFromIngredients: string[];
  alreadyThere: string[];
  leftOut: { name: string; reason: string }[];
}

/** For how many days the API asks how they count; null when it refused the file for something else */
export function unmarkedDays({ error }: HttpErrorResponse): number | null {
  return error?.code === 'UNMARKED_DAYS' ? error.days : null;
}

/** Why an import failed. When the API refuses the file itself, its message is written for the user */
export function importError(err: HttpErrorResponse): string {
  const message: unknown = err.error?.message;
  return err.status === 400 && typeof message === 'string' ? message : saveError(err);
}

/**
 * Imports from the full export of another app. An import whose user has since
 * signed out or been replaced ends with neither an answer nor an error.
 */
@Injectable({ providedIn: 'root' })
export class ImportService {
  private http = inject(HttpClient);
  private authService = inject(AuthService);
  private weighIns = inject(WeighInsService);

  /** Saves its weigh-ins and days of food; the weigh-ins and the expenditure are then loaded again */
  history(file: File, unmarked?: UnmarkedDays): Observable<HistoryImport> {
    return this.send<HistoryImport>('history', file, unmarked && { unmarkedDays: unmarked }).pipe(
      tap(() => this.weighIns.refresh()),
    );
  }

  foods(file: File): Observable<FoodImport> {
    return this.send<FoodImport>('foods', file);
  }

  private send<T>(part: string, file: File, fields: Record<string, string> = {}): Observable<T> {
    const body = new FormData();
    for (const [name, value] of Object.entries(fields)) body.append(name, value);
    body.append('file', file, file.name);
    const userId = this.userId();
    const sameUser = () => this.userId() === userId;
    return this.http.post<T>(`${environment.apiUrl}/imports/${part}`, body).pipe(
      catchError((error: unknown) => (sameUser() ? throwError(() => error) : EMPTY)),
      filter(sameUser),
    );
  }

  private userId() {
    return this.authService.currentUser()?.id;
  }
}
