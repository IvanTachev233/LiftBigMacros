import { Injectable, WritableSignal, computed, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { EMPTY, Observable, catchError, filter, of, tap, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';
import { byName } from './foods.service';
import { NutrientName, WithNutrients } from './nutrients';
import { Values } from './nutrition';

/** A food of a recipe with its weight, and what that comes to */
export interface Ingredient extends Values {
  /** New after every save of the recipe */
  id: string;
  /** Null once the food was deleted; the ingredient keeps its values */
  foodId: string | null;
  name: string;
  grams: number;
}

/** A recipe as the API answers it */
export interface Recipe {
  id: string;
  name: string;
  servings: number;
  /** Null for one that was never weighed, which is logged by servings only */
  cookedGrams: number | null;
  ingredients: Ingredient[];
  /** Of the whole recipe. An amount is worked out from these */
  totals: Values & WithNutrients;
  /** These two are rounded, so only for showing */
  perServing: Values & WithNutrients;
  per100g: (Values & WithNutrients) | null;
  /** Those an ingredient has no value for, so that their sums are "at least" */
  incompleteNutrients?: NutrientName[];
}

/** A food, or an ingredient the recipe already has, for one whose food is gone */
export type SaveIngredient = { grams: number } & ({ foodId: string } | { ingredientId: string });

/** A recipe as the API takes it; its limits are in the API's recipe.dto.ts */
export interface SaveRecipe {
  name: string;
  servings: number;
  cookedGrams: number | null;
  ingredients: SaveIngredient[];
}

/** A recipe as it was saved, or null for one that was deleted */
interface Change {
  id: string;
  recipe: Recipe | null;
}

interface UserRecipes {
  loaded: WritableSignal<Recipe[] | null>;
  /** Deleted, but with Undo still offered */
  hidden: WritableSignal<ReadonlySet<string>>;
  /** Every change so far, for answers to requests older than it */
  changes: Change[];
}

/**
 * The user's recipes, null until they are loaded; after a save or a delete the
 * list is right at once. A corrected food changes the recipes made with it,
 * which shows once they are loaded again. A request whose user has since signed
 * out or been replaced ends with neither an answer nor an error.
 */
@Injectable({ providedIn: 'root' })
export class RecipesService {
  private http = inject(HttpClient);
  private authService = inject(AuthService);
  private url = `${environment.apiUrl}/recipes`;

  private userId = computed(() => this.authService.currentUser()?.id);

  /** New and empty for each user */
  private own = computed<UserRecipes>(() => {
    this.userId();
    return { loaded: signal(null), hidden: signal(new Set()), changes: [] };
  });

  readonly recipes = computed(() => {
    const { loaded, hidden } = this.own();
    return loaded()?.filter(({ id }) => !hidden().has(id)) ?? null;
  });

  load(): Observable<unknown> {
    return this.request(this.http.get<Recipe[]>(this.url), (own, recipes, changes) =>
      own.loaded.set(changes.reduce(changeList, recipes)),
    );
  }

  /** Saves a new recipe, or with an id puts it in place of that one */
  save(recipe: SaveRecipe, id?: string): Observable<Recipe> {
    const saved = id
      ? this.http.put<Recipe>(`${this.url}/${id}`, recipe)
      : this.http.post<Recipe>(this.url, recipe);
    return this.request(saved, (own, answer) => change(own, { id: answer.id, recipe: answer }));
  }

  /** Takes it off the list until it is deleted, or put back by Undo */
  hide(id: string) {
    this.own().hidden.update((hidden) => new Set(hidden).add(id));
  }

  restore(id: string) {
    this.own().hidden.update((hidden) => new Set([...hidden].filter((other) => other !== id)));
  }

  delete(id: string): Observable<unknown> {
    const deleted = this.http.delete<unknown>(`${this.url}/${id}`).pipe(
      // Already deleted on another device
      catchError((err: HttpErrorResponse) => (err.status === 404 ? of(null) : throwError(() => err))),
    );
    return this.request(deleted, (own) => change(own, { id, recipe: null }));
  }

  /** Hands the answer on with the changes made since the request, which it may not have */
  private request<T>(
    request: Observable<T>,
    take: (own: UserRecipes, answer: T, changes: Change[]) => void,
  ): Observable<T> {
    const own = this.own();
    const before = own.changes.length;
    const sameUser = () => this.own() === own;
    return request.pipe(
      catchError((error: unknown) => (sameUser() ? throwError(() => error) : EMPTY)),
      filter(sameUser),
      tap((answer) => take(own, answer, own.changes.slice(before))),
    );
  }
}

function change(own: UserRecipes, made: Change) {
  own.changes.push(made);
  own.loaded.update((recipes) => recipes && changeList(recipes, made));
}

function changeList(recipes: Recipe[], { id, recipe }: Change): Recipe[] {
  const others = recipes.filter((other) => other.id !== id);
  return recipe ? [...others, recipe].sort(byName) : others;
}
