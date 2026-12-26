import { Component, OnDestroy, OnInit, Type, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { IonicModule } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { add } from 'ionicons/icons';
import { EMPTY, Observable, Subject, catchError, finalize, forkJoin, shareReplay, switchMap, timer } from 'rxjs';
import { FoodLogService, LogEntry } from '../../core/food-log.service';
import { Food, FoodSearch, FoodsService, Product } from '../../core/foods.service';
import { localDay } from '../../core/local-date';
import { Recipe, RecipesService } from '../../core/recipes.service';
import { loadError, saveError } from '../../core/save-error';
import { FoodDataCreditComponent } from '../../shared/food-data-credit.component';
import { BottomSheetService } from '../../shared/ui/bottom-sheet.service';
import { ChipGroupComponent } from '../../shared/ui/chip-group.component';
import { NoticeService } from '../../shared/ui/notice.service';
import { GRAMS_UNIT, Measured, entryName, shownKcal, usualAmount, usualRecipeAmount } from './amount';
import { AmountSheetComponent } from './amount-sheet.component';
import { dayTitle, timeNow } from './days';
import { LogSheet } from './log-sheet';
import { QuickAddSheetComponent } from './quick-add-sheet.component';

/** What the flow was closed with to make a new food, for opening it again */
export interface ReturnWithFood {
  /** The user's foods before it, so that the new one can come first */
  known: Food[] | null;
  time: string;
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
 * Adds foods, recipes and products to the shown day, one after another: it stays open until it is
 * closed. Closes as 'new-food', with the time that was set, for the page to
 * open the form of a new food.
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
  private bottomSheet = inject(BottomSheetService);
  private notices = inject(NoticeService);

  returning: ReturnWithFood | null = null;

  protected readonly tabs = [
    { value: 'recent', label: 'Recent' },
    { value: 'frequent', label: 'Frequent' },
    { value: 'all', label: 'All foods' },
    { value: 'recipes', label: 'Recipes' },
  ];
  protected readonly dayTitle = computed(() => dayTitle(this.log.date(), localDay()));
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
    if (this.query().trim()) return 'No foods match.';
    return this.tab() === 'recipes' ? 'No recipes yet. Make one in Library.' : 'No foods yet.';
  });

  constructor() {
    super();
    addIcons({ add });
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
    if (this.returning) this.time.set(this.returning.time);
    this.load();
  }

  ngOnDestroy() {
    this.closed = true;
    // It would cover the buttons of the day, where the entry can be deleted (draft — Ivan to confirm)
    this.notices.clear();
    // Not after each add, which would move the rows under the user's thumb
    if (this.addedAny) this.refreshRecent();
  }

  protected load() {
    this.loadFailed.set('');
    // The recents of the last time are right, and asking again could move the rows
    const recent = this.foods.recent() ? [] : [this.foods.loadRecent()];
    forkJoin([this.foods.load(), this.recipes.load(), ...recent]).subscribe({ error: (err: HttpErrorResponse) => this.loadFailed.set(loadError(err)) });
  }

  protected chooseTab(tab: string | null) {
    this.chosenTab.set(tab);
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
      openAmount: () => void this.openAmount(food.name, { food }),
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
      openAmount: () => void this.openAmount(name, { food, copy }),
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
    const openAmount = () => void this.openAmount(name, { recipe });
    const addUsual = () =>
      this.add(id, () => this.log.addRecipe({ ...this.when(), recipeId: id, servingCount: amount }));
    // The sheet says why, and takes less (draft — Ivan to confirm)
    return { id, name, usual: text, kcal: shownKcal(kcal), addUsual: refused ? openAmount : addUsual, openAmount };
  }

  private add(id: string, request: () => Observable<LogEntry>) {
    if (!this.time() || this.adding().has(id)) return;
    this.adding.update((adding) => new Set(adding).add(id));
    const query = this.query();
    request()
      .pipe(finalize(() => this.adding.update((adding) => new Set([...adding].filter((other) => other !== id)))))
      .subscribe({
        next: (entry) => this.added(entry, query),
        error: (err: HttpErrorResponse) => this.notices.error(saveError(err)),
      });
  }

  private async openAmount(name: string, of: { food: Food } | { recipe: Recipe } | { food: Measured; copy: () => Observable<Food> }) {
    if (!this.time()) return;
    await this.openSheet(AmountSheetComponent, name, { ...of, ...this.when() });
  }

  protected async openQuickAdd() {
    if (!this.time()) return;
    await this.openSheet(QuickAddSheetComponent, 'Quick add', this.when());
  }

  protected newFood() {
    this.close('new-food', this.time());
  }

  protected done() {
    this.close('cancel');
  }

  private async openSheet(sheet: Type<unknown>, label: string, props: Record<string, unknown>) {
    // It would cover the fields of the sheet
    this.notices.clear();
    const { data } = await this.bottomSheet.open<LogEntry>(sheet, { label, props });
    if (data) this.added(data);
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

  private added(entry: LogEntry, query = this.query()) {
    // The answer can come after the flow has closed, on the day then
    if (this.closed) {
      this.refreshRecent();
      return;
    }
    this.addedAny = true;
    // Back to the list for the next food, unless its name is being typed already (draft — Ivan to confirm)
    if (this.query() === query) this.type('');
    const footer = this.host.nativeElement.querySelector<HTMLElement>('ion-footer');
    void this.notices.added(entryName(entry), () => this.undo(entry), footer ?? undefined);
  }

  private refreshRecent() {
    if (this.sameUser()) this.foods.loadRecent().subscribe({ error: () => undefined });
  }

  private undo({ id }: LogEntry) {
    this.log.hide(id);
    this.log.delete(id).subscribe({
      error: (err: HttpErrorResponse) => {
        this.log.restore(id);
        void this.notices.error(saveError(err));
      },
    });
  }
}
