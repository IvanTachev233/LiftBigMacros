import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { IonicModule } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { add, checkmark } from 'ionicons/icons';
import { EMPTY, Observable, Subject, catchError, finalize, forkJoin, shareReplay, switchMap, timer } from 'rxjs';
import { FoodLogService, LogEntry } from '../../core/food-log.service';
import { Food, FoodSearch, FoodsService, Product } from '../../core/foods.service';
import { GoalsService } from '../../core/goals.service';
import { localDay } from '../../core/local-date';
import { Recipe, RecipesService } from '../../core/recipes.service';
import { loadError, saveError } from '../../core/save-error';
import { FoodDataCreditComponent } from '../../shared/food-data-credit.component';
import { ChipGroupComponent } from '../../shared/ui/chip-group.component';
import { FullModalService } from '../../shared/ui/full-modal.service';
import { NoticeService } from '../../shared/ui/notice.service';
import { GRAMS_UNIT, Measured, shownKcal, usualAmount, usualRecipeAmount } from './amount';
import { dayTitle, timeNow } from './days';
import { FoodWindowComponent } from './food-window.component';
import { LogSheet } from './log-sheet';

/** One that was added while the flow is open */
interface Added {
  entry: LogEntry;
  /** Of its row; null for a quick add */
  row: string | null;
}

/** What the flow was closed with to edit or make a food or a recipe, for opening it again */
export interface LeftFlow {
  /** The editor's page */
  url: string;
  /** The user's foods before a new one, so that it can come first; null when none is made */
  known: Food[] | null;
  time: string;
  tab: string | null;
  added: Added[];
  /** The id of the food or recipe whose window was open */
  open: string | null;
}

/** How long the typing rests before the API is asked (draft — Ivan to confirm) */
const SEARCH_DELAY_MS = 250;
// The API's limits of a text, from its food-search.dto.ts
const MIN_SEARCH_LENGTH = 2;
const MAX_SEARCH_LENGTH = 100;

/** A food, a recipe or a product in the list */
interface Row {
  id: string;
  name: string;
  /** What one tap adds, and its calories */
  usual: string;
  kcal: string;
  addUsual: () => void;
  openAmount: () => void;
}

/** Rows that come from the same place, which the results of a search say above them */
interface Part {
  source: string | null;
  rows: Row[];
  /** They are products of Open Food Facts */
  credited?: boolean;
}

/**
 * Adds foods, recipes and products to the shown day, one after another: it
 * stays open until it is closed. Closes as 'leave' for the page to open an
 * editor, and to open the flow again with what it had when it left.
 */
@Component({
  selector: 'app-add-flow',
  templateUrl: './add-flow.component.html',
  styleUrls: ['./add-flow.component.scss'],
  standalone: true,
  imports: [IonicModule, ChipGroupComponent, FoodDataCreditComponent],
})
export class AddFlowComponent extends LogSheet implements OnInit, OnDestroy {
  private log = inject(FoodLogService);
  private foods = inject(FoodsService);
  private recipes = inject(RecipesService);
  private fullModal = inject(FullModalService);
  private goals = inject(GoalsService);
  private notices = inject(NoticeService);

  returning: LeftFlow | null = null;

  protected readonly tabs = [
    { value: 'recent', label: 'Recent' },
    { value: 'frequent', label: 'Frequent' },
    { value: 'all', label: 'All foods' },
    { value: 'recipes', label: 'Recipes' },
  ];
  protected readonly dayTitle = computed(() => dayTitle(this.log.date(), localDay()));
  /** The calories to the day's target; null without one */
  protected readonly left = computed(() => {
    const [day, goal] = [this.log.day(), this.goals.on(this.log.date())];
    if (!day || !goal?.targets) return null;
    const left = Math.round(goal.targets.kcal) - Math.round(day.totals.kcal);
    return { kcal: shownKcal(Math.abs(left)), over: left < 0 };
  });
  /** Stays as set for the next foods */
  protected readonly time = signal(timeNow());
  protected readonly maxSearchLength = MAX_SEARCH_LENGTH;
  protected readonly query = signal('');
  private texts = new Subject<{ text: string; wait: number }>();
  /** The API's last answer to a search, kept while the next one is on its way */
  private found = signal<FoodSearch | null>(null);
  protected readonly searching = signal(false);
  protected readonly searchFailed = signal('');
  /** The own foods made of products while it is open, by barcode, so that none is copied twice */
  private copies = new Map<string, Observable<Food>>();
  protected readonly loadFailed = signal('');
  /** What has a request running, which can't be added again until it ends */
  protected readonly adding = signal<ReadonlySet<string>>(new Set());
  /** In the order they were added, for the count on each plus and for Undo */
  protected readonly added = signal<Added[]>([]);
  private readonly counts = computed(() => {
    const counts = new Map<string, number>();
    for (const { row } of this.added()) if (row) counts.set(row, (counts.get(row) ?? 0) + 1);
    return counts;
  });
  protected readonly addedText = computed(() => {
    const count = this.added().length;
    return `${count} ${count === 1 ? 'food' : 'foods'} added`;
  });
  protected readonly addedKcal = computed(() =>
    shownKcal(this.added().reduce((sum, { entry }) => sum + entry.kcal, 0)),
  );
  private addedAny = false;
  private closed = false;

  private chosenTab = signal<string | null>(null);
  protected readonly tab = computed(
    () => this.chosenTab() ?? (this.foods.recent()?.length === 0 ? 'all' : 'recent'),
  );

  /** Null until loaded; none without rows */
  protected readonly parts = computed<Part[] | null>(() => {
    const query = this.query().trim().toLowerCase();
    const parts = query ? this.results(query) : this.listed();
    return parts && parts.filter(({ rows }) => rows.length);
  });
  /** For a search, in a place that is always there, so that a screen reader reads it out. (wording: draft — Ivan to confirm) */
  protected readonly status = computed(() => {
    if (!this.query().trim() || this.searchFailed()) return '';
    if (this.searching()) return 'Searching…';
    const count = this.parts()?.reduce((sum, { rows }) => sum + rows.length, 0) ?? 0;
    return `${count} ${count === 1 ? 'result' : 'results'}`;
  });
  /** (wording: draft — Ivan to confirm) */
  protected readonly noRows = computed(() => {
    if (this.query().trim()) return 'No food or recipe with that name. Add it with Quick add or New food.';
    return this.tab() === 'recipes' ? 'No recipes yet. Make one in Library.' : 'No foods yet.';
  });

  constructor() {
    super();
    addIcons({ add, checkmark });
    this.texts
      .pipe(
        switchMap(({ text, wait }) => (text ? this.search(text, wait) : EMPTY)),
        takeUntilDestroyed(),
      )
      .subscribe((found) => {
        this.found.set(found);
        this.searching.set(false);
      });
  }

  ngOnInit() {
    const { returning } = this;
    if (returning) {
      this.time.set(returning.time);
      this.chosenTab.set(returning.tab);
      // Without those deleted on the day meanwhile
      const left = new Set(this.log.day()?.entries.map(({ id }) => id));
      this.added.set(returning.added.filter(({ entry }) => left.has(entry.id)));
    }
    this.load();
  }

  ngOnDestroy() {
    this.closed = true;
    // Not after each add, which would move the rows under the user's thumb
    if (this.addedAny) this.refreshRecent();
  }

  protected load() {
    this.loadFailed.set('');
    // The recents of the last time are right, and asking again could move the rows
    const recent = this.foods.recent() ? [] : [this.foods.loadRecent()];
    forkJoin([this.foods.load(), this.recipes.load(), ...recent]).subscribe({
      next: () => this.openAgain(),
      error: (err: HttpErrorResponse) => this.loadFailed.set(loadError(err)),
    });
  }

  /** Its list in place of what was searched for */
  protected chooseTab(tab: string | null) {
    this.chosenTab.set(tab);
    this.type('');
  }

  /** How often it was added while the flow is open */
  protected count(row: Row): number {
    return this.counts().get(row.id) ?? 0;
  }

  protected plusLabel(row: Row): string {
    const count = this.count(row);
    const added = `${row.name}, added ${count} ${count === 1 ? 'time' : 'times'}. Add another`;
    return count ? added : `Add ${row.name}, ${row.usual}`;
  }

  /** Also asks the API, once the typing rests, about a text that is long enough for it */
  protected type(query: string, wait = SEARCH_DELAY_MS) {
    const text = query.trim();
    // Not for the list without a text, which would move under the user's thumb after each add.
    // Ionic adds the method once the element has loaded
    if (text !== this.query().trim()) void this.host.nativeElement.querySelector('ion-content')?.scrollToTop?.();
    this.query.set(query);
    // An emoji is one character for the API too
    const asks = [...text].length >= MIN_SEARCH_LENGTH;
    this.searching.set(asks);
    this.searchFailed.set('');
    if (!asks) this.found.set(null);
    this.texts.next({ text: asks ? text : '', wait });
  }

  protected searchAgain() {
    this.type(this.query(), 0);
    // The button goes, and the focus would be lost with it
    void this.host.nativeElement.querySelector('ion-searchbar')?.setFocus?.();
  }

  private search(text: string, wait: number): Observable<FoodSearch> {
    return timer(wait).pipe(
      switchMap(() => this.foods.search(text)),
      catchError((err: HttpErrorResponse) => {
        this.found.set(null);
        this.searching.set(false);
        this.searchFailed.set(loadError(err));
        return EMPTY;
      }),
    );
  }

  private listed(): Part[] | null {
    const rows =
      this.tab() === 'recipes'
        ? this.recipes.recipes()?.map((recipe) => this.recipeRow(recipe))
        : this.shownFoods()?.map((food) => this.foodRow(food));
    return rows ? [{ source: null, rows }] : null;
  }

  /**
   * Own foods and recipes with the text in their name are there at once. The
   * API's answer adds foods with a name like it below them, and the products.
   * These stay until the next answer, so that no row moves with each letter.
   */
  private results(query: string): Part[] | null {
    const [foods, recipes] = [this.foods.foods(), this.recipes.recipes()];
    if (!foods || !recipes) return null;
    const matches = ({ name }: { name: string }) => name.toLowerCase().includes(query);
    const without = (list: Food[], listed: Food[]) => list.filter(({ id }) => !listed.some((food) => food.id === id));
    const found = this.found() ?? { recent: [], own: [], products: [] };
    const recentMatches = (this.foods.recent() ?? []).filter(matches);
    const ownMatches = without(foods.filter(matches), recentMatches);
    const shown = [...recentMatches, ...ownMatches];
    const recent = [...recentMatches, ...without(found.recent, shown)];
    const own = [...ownMatches, ...without(found.own, [...shown, ...recent])];
    // (wording: draft — Ivan to confirm)
    return [
      { source: 'Recent', rows: recent.map((food) => this.foodRow(food)) },
      { source: 'Your foods', rows: own.map((food) => this.foodRow(food)) },
      { source: 'Recipes', rows: recipes.filter(matches).map((recipe) => this.recipeRow(recipe)) },
      { source: 'Products', rows: found.products.map((product) => this.productRow(product)), credited: true },
    ];
  }

  private foodRow(food: Food): Row {
    const { unit, amount, text, kcal } = usualAmount(food);
    const usual = unit === GRAMS_UNIT ? { grams: amount } : { servingId: unit.id, servingCount: amount };
    return {
      id: food.id,
      name: food.name,
      usual: text,
      kcal: shownKcal(kcal),
      addUsual: () => this.add(food.id, () => this.log.addFood({ ...this.when(), foodId: food.id, ...usual })),
      openAmount: () => void this.openWindow(food.id, food.name, { food }, `/library/foods/${food.id}`),
    };
  }

  private productRow(product: Product): Row {
    const { barcode, name, brand, per100g } = product;
    const food: Measured = { name, per100g, servings: [] };
    const { amount, text, kcal } = usualAmount(food);
    const copy = () => this.copyOf(barcode);
    return {
      id: barcode,
      name,
      usual: brand ? `${brand} · ${text}` : text,
      kcal: shownKcal(kcal),
      addUsual: () => {
        const when = this.when();
        this.add(barcode, () =>
          copy().pipe(switchMap(({ id }) => this.log.addFood({ ...when, foodId: id, grams: amount }))),
        );
      },
      openAmount: () => void this.openWindow(barcode, name, { food, copy }),
    };
  }

  private copyOf(barcode: string): Observable<Food> {
    // One that is on its way is shared; one that failed is asked for again
    const copy = this.copies.get(barcode) ?? this.foods.copyProduct(barcode).pipe(shareReplay(1));
    this.copies.set(barcode, copy);
    return copy;
  }

  private recipeRow(recipe: Recipe): Row {
    const { id, name } = recipe;
    const { amount, text, kcal, refused } = usualRecipeAmount(recipe);
    const openAmount = () => void this.openWindow(id, name, { recipe }, `/library/recipes/${id}`);
    const addUsual = () =>
      this.add(id, () => this.log.addRecipe({ ...this.when(), recipeId: id, servingCount: amount }));
    // The window says why, and takes less (draft — Ivan to confirm)
    return { id, name, usual: text, kcal: shownKcal(kcal), addUsual: refused ? openAmount : addUsual, openAmount };
  }

  private add(id: string, request: () => Observable<LogEntry>) {
    if (!this.time() || this.adding().has(id)) return;
    this.adding.update((adding) => new Set(adding).add(id));
    request()
      .pipe(finalize(() => this.adding.update((adding) => new Set([...adding].filter((other) => other !== id)))))
      .subscribe({
        next: (entry) => this.keep(entry, id),
        error: (err: HttpErrorResponse) => this.notices.error(saveError(err)),
      });
  }

  /** `editor` is the page for changing the food or recipe itself; a product has none */
  private async openWindow(row: string | null, label: string, of: Record<string, unknown>, editor?: string) {
    if (!this.time()) return;
    const props = { ...of, ...this.when() };
    const { role, data } = await this.fullModal.open<LogEntry>(FoodWindowComponent, { label, props });
    if (role === 'edit' && editor) this.leave(editor, { open: row });
    else if (data) this.keep(data, row);
  }

  protected openQuickAdd() {
    void this.openWindow(null, 'Quick add', {});
  }

  protected newFood() {
    this.leave('/library/foods/new', { known: this.foods.foods() });
  }

  protected done() {
    this.close('cancel');
  }

  private leave(url: string, left: Partial<LeftFlow>) {
    const now = { time: this.time(), tab: this.chosenTab(), added: this.added() };
    this.close('leave', { url, known: null, open: null, ...now, ...left } satisfies LeftFlow);
  }

  /** The window that was left for its editor, now with what was saved there */
  private openAgain() {
    const open = this.returning?.open;
    if (!open || this.closed) return;
    this.returning = { ...this.returning!, open: null };
    const food = this.foods.foods()?.find(({ id }) => id === open);
    const recipe = this.recipes.recipes()?.find(({ id }) => id === open);
    const row = food ? this.foodRow(food) : recipe && this.recipeRow(recipe);
    row?.openAmount();
  }

  private when() {
    return { date: this.log.date(), time: this.time() };
  }

  private shownFoods(): Food[] | null {
    const own = this.foods.foods();
    if (this.tab() === 'all') return own;
    const listed = this.tab() === 'recent' ? this.foods.recent() : this.foods.frequent();
    const before = this.returning?.known;
    if (this.tab() !== 'recent' || !before) return listed;
    const known = new Set([...before, ...(listed ?? [])].map(({ id }) => id));
    return listed && [...(own ?? []).filter(({ id }) => !known.has(id)), ...listed];
  }

  private keep(entry: LogEntry, row: string | null) {
    // The answer can come after the flow has closed, on the day then
    if (this.closed) {
      this.refreshRecent();
      return;
    }
    this.addedAny = true;
    this.added.update((added) => [...added, { entry, row }]);
  }

  private refreshRecent() {
    if (this.sameUser()) this.foods.loadRecent().subscribe({ error: () => undefined });
  }

  /** Takes back the one added last */
  protected undo() {
    const last = this.added()[this.added().length - 1] as Added | undefined;
    if (!last) return;
    const { id } = last.entry;
    this.added.update((added) => added.slice(0, -1));
    this.log.hide(id);
    this.log.delete(id).subscribe({
      error: (err: HttpErrorResponse) => {
        this.log.restore(id);
        this.added.update((added) => [...added, last]);
        void this.notices.error(saveError(err));
      },
    });
  }
}
