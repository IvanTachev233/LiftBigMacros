import { Injectable, WritableSignal, computed, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { EMPTY, Observable, catchError, filter, forkJoin, map, of, tap, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';
import { WithNutrients } from './nutrients';
import { Values } from './nutrition';

export interface Serving extends Values {
  id: string;
  name: string;
  grams: number;
}

/** A food as the API answers it */
export interface Food {
  id: string;
  name: string;
  /** As the user typed the values */
  nutrition: { grams: number } & Values & WithNutrients;
  /** To six decimal places, for working out an amount before logging it */
  per100g: Values & WithNutrients;
  servings: Serving[];
}

/** A food as the API takes it; its limits are in the API's food.dto.ts */
export interface SaveFood {
  name: string;
  nutrition: { grams: number } & Values & WithNutrients;
  servings: Pick<Serving, 'name' | 'grams'>[];
}

/** A product of the food database, which is not a food of the user until it is copied */
export interface Product {
  barcode: string;
  name: string;
  brand: string | null;
  per100g: Values & WithNutrients;
}

/** What the API finds for a text, each list in the order to show it */
export interface FoodSearch {
  recent: Food[];
  /** The user's other foods */
  own: Food[];
  products: Product[];
}

/** A food as it was saved, or null for one that was deleted */
interface Change {
  id: string;
  food: Food | null;
}

type FoodList = WritableSignal<Food[] | null>;

interface Lists {
  own: FoodList;
  recent: FoodList;
  frequent: FoodList;
  /** Deleted, but with Undo still offered */
  hidden: WritableSignal<ReadonlySet<string>>;
  /** Every change so far, for answers to requests older than it */
  changes: Change[];
}

/**
 * The user's own foods, and the ones logged last and most often. Each list is
 * null until it is loaded; after a save or a delete all of them are right at
 * once. A request whose user has since signed out or been replaced ends with
 * neither an answer nor an error.
 */
@Injectable({ providedIn: 'root' })
export class FoodsService {
  private http = inject(HttpClient);
  private authService = inject(AuthService);
  private url = `${environment.apiUrl}/foods`;

  private userId = computed(() => this.authService.currentUser()?.id);

  /** New and empty for each user */
  private lists = computed<Lists>(() => {
    this.userId();
    return { own: signal(null), recent: signal(null), frequent: signal(null), hidden: signal(new Set()), changes: [] };
  });

  readonly foods = computed(() => this.visible(this.lists().own()));
  readonly recent = computed(() => this.visible(this.lists().recent()));
  readonly frequent = computed(() => this.visible(this.lists().frequent()));
  /** Also those that are hidden, which a recipe still has */
  readonly foodsWithHidden = computed(() => this.lists().own());

  load(): Observable<unknown> {
    return this.request(this.http.get<Food[]>(this.url), (lists, foods, changes) =>
      lists.own.set(changes.reduce(changeOwn, foods)),
    );
  }

  loadRecent(): Observable<unknown> {
    const both = forkJoin({
      recent: this.http.get<Food[]>(`${this.url}/recent`),
      frequent: this.http.get<Food[]>(`${this.url}/frequent`),
    });
    return this.request(both, (lists, { recent, frequent }, changes) => {
      lists.recent.set(changes.reduce(changeLogged, recent));
      lists.frequent.set(changes.reduce(changeLogged, frequent));
    });
  }

  /** Saves a new food, or with an id puts it in place of that one */
  save(food: SaveFood, id?: string): Observable<Food> {
    const saved = id
      ? this.http.put<Food>(`${this.url}/${id}`, food)
      : this.http.post<Food>(this.url, food);
    return this.request(saved, (lists, answer) => change(lists, { id: answer.id, food: answer }));
  }

  /** Finds foods and products like the text, which has 2 to 100 characters */
  search(text: string): Observable<FoodSearch> {
    const found = this.http.get<FoodSearch>(`${environment.apiUrl}/food-search`, { params: { q: text } });
    return this.request(found, () => undefined).pipe(
      map(({ recent, own, products }) => ({ recent: this.visible(recent)!, own: this.visible(own)!, products })),
    );
  }

  /** Makes an own food of a product, a new one each time */
  copyProduct(barcode: string): Observable<Food> {
    const copied = this.http.post<Food>(`${environment.apiUrl}/products/${encodeURIComponent(barcode)}/copy`, null);
    return this.request(copied, (lists, food) => change(lists, { id: food.id, food }));
  }

  /** Takes it off every list until it is deleted, or put back by Undo */
  hide(id: string) {
    this.lists().hidden.update((hidden) => new Set(hidden).add(id));
  }

  restore(id: string) {
    this.lists().hidden.update((hidden) => new Set([...hidden].filter((other) => other !== id)));
  }

  delete(id: string): Observable<unknown> {
    const deleted = this.http.delete<unknown>(`${this.url}/${id}`).pipe(
      // Already deleted on another device
      catchError((err: HttpErrorResponse) => (err.status === 404 ? of(null) : throwError(() => err))),
    );
    return this.request(deleted, (lists) =>
      change(lists, { id, food: null }),
    );
  }

  private visible(foods: Food[] | null): Food[] | null {
    const hidden = this.lists().hidden();
    return foods && foods.filter(({ id }) => !hidden.has(id));
  }

  /** Hands the answer on with the changes made since the request, which it may not have */
  private request<T>(
    request: Observable<T>,
    take: (lists: Lists, answer: T, changes: Change[]) => void,
  ): Observable<T> {
    const lists = this.lists();
    const before = lists.changes.length;
    const sameUser = () => this.lists() === lists;
    return request.pipe(
      catchError((error: unknown) => (sameUser() ? throwError(() => error) : EMPTY)),
      filter(sameUser),
      tap((answer) => take(lists, answer, lists.changes.slice(before))),
    );
  }
}

function change(lists: Lists, made: Change) {
  lists.changes.push(made);
  lists.own.update((foods) => foods && changeOwn(foods, made));
  lists.recent.update((foods) => foods && changeLogged(foods, made));
  lists.frequent.update((foods) => foods && changeLogged(foods, made));
}

function changeOwn(foods: Food[], { id, food }: Change): Food[] {
  const others = foods.filter((other) => other.id !== id);
  return food ? [...others, food].sort(byName) : others;
}

/** A saved food keeps its place here, and a new one has none until it is logged */
function changeLogged(foods: Food[], { id, food }: Change): Food[] {
  if (!food) return foods.filter((other) => other.id !== id);
  return foods.map((other) => (other.id === id ? food : other));
}

/** The API's order, of recipes too: its database compares lowercase names by character code */
export function byName(a: Pick<Food, 'id' | 'name'>, b: Pick<Food, 'id' | 'name'>): number {
  const [nameA, nameB] = [a.name.toLowerCase(), b.name.toLowerCase()];
  if (nameA !== nameB) return nameA < nameB ? -1 : 1;
  return a.id < b.id ? -1 : 1;
}
