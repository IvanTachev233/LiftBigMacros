import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { NutrientName } from './nutrients';
import { userResource } from './user-resource';

/** Reach at least the amount, stay below it, or only show what was eaten */
export type NutrientTargetKind = 'MIN' | 'MAX' | 'NONE';

export interface NutrientTargetValue {
  kind: NutrientTargetKind;
  /** A day, in the nutrient's own unit; null without a target */
  amount: number | null;
}

export interface NutrientTarget extends NutrientTargetValue {
  nutrient: NutrientName;
  /** What it is without the user's own */
  default: NutrientTargetValue;
}

/** The user's target for each nutrient. Those of the calories and macros come from the goal */
@Injectable({ providedIn: 'root' })
export class NutrientTargetsService {
  private http = inject(HttpClient);
  private url = `${environment.apiUrl}/nutrient-targets`;
  private targets = userResource(() => this.http.get<NutrientTarget[]>(this.url));

  /** Null until they are loaded */
  readonly all = this.targets.value;
  readonly error = this.targets.error;
  private byNutrient = computed(() => new Map(this.all()?.map((target) => [target.nutrient, target])));

  refresh() {
    this.targets.refresh();
  }

  /** Undefined until they are loaded */
  of(nutrient: string): NutrientTarget | undefined {
    return this.byNutrient().get(nutrient as NutrientName);
  }

  save(nutrient: NutrientName, { kind, amount }: NutrientTargetValue): Observable<NutrientTarget> {
    return this.targets
      .forUser(this.http.put<NutrientTarget>(`${this.url}/${nutrient}`, { kind, amount }))
      .pipe(
        tap((saved) =>
          this.targets.update((all) => all.map((target) => (target.nutrient === nutrient ? saved : target))),
        ),
      );
  }

  /** Every nutrient back to its default */
  resetAll(): Observable<unknown> {
    return this.targets
      .forUser(this.http.delete(this.url))
      .pipe(tap(() => this.targets.update((all) => all.map((target) => ({ ...target, ...target.default })))));
  }
}
