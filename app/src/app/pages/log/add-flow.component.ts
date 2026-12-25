import { Component, OnDestroy, OnInit, Type, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { IonicModule } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { add } from 'ionicons/icons';
import { finalize, forkJoin } from 'rxjs';
import { FoodLogService, LogEntry } from '../../core/food-log.service';
import { Food, FoodsService } from '../../core/foods.service';
import { localDay } from '../../core/local-date';
import { loadError, saveError } from '../../core/save-error';
import { BottomSheetService } from '../../shared/ui/bottom-sheet.service';
import { ChipGroupComponent } from '../../shared/ui/chip-group.component';
import { NoticeService } from '../../shared/ui/notice.service';
import { GRAMS_UNIT, entryName, shownKcal, usualAmount } from './amount';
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

/**
 * Adds foods to the shown day, one after another: it stays open until it is
 * closed. Closes as 'new-food', with the time that was set, for the page to
 * open the form of a new food.
 */
@Component({
  selector: 'app-add-flow',
  templateUrl: './add-flow.component.html',
  styleUrls: ['./add-flow.component.scss'],
  standalone: true,
  imports: [IonicModule, ChipGroupComponent],
})
export class AddFlowComponent extends LogSheet implements OnInit, OnDestroy {
  private log = inject(FoodLogService);
  private foods = inject(FoodsService);
  private bottomSheet = inject(BottomSheetService);
  private notices = inject(NoticeService);

  returning: ReturnWithFood | null = null;

  protected readonly tabs = [
    { value: 'recent', label: 'Recent' },
    { value: 'frequent', label: 'Frequent' },
    { value: 'all', label: 'All foods' },
  ];
  protected readonly dayTitle = computed(() => dayTitle(this.log.date(), localDay()));
  /** Stays as set for the next foods */
  protected readonly time = signal(timeNow());
  protected readonly query = signal('');
  protected readonly loadFailed = signal('');
  /** Foods whose request is running, which can't be added again until it ends */
  protected readonly adding = signal<ReadonlySet<string>>(new Set());
  private addedAny = false;
  private closed = false;

  private chosenTab = signal<string | null>(null);
  protected readonly tab = computed(
    () => this.chosenTab() ?? (this.foods.recent()?.length === 0 ? 'all' : 'recent'),
  );

  /** Null until loaded */
  protected readonly rows = computed(() =>
    this.shownFoods()?.map((food) => {
      const { text, kcal } = usualAmount(food);
      return { food, usual: text, kcal: shownKcal(kcal) };
    }),
  );

  constructor() {
    super();
    addIcons({ add });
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
    const loads = this.foods.recent() ? [this.foods.load()] : [this.foods.load(), this.foods.loadRecent()];
    forkJoin(loads).subscribe({ error: (err: HttpErrorResponse) => this.loadFailed.set(loadError(err)) });
  }

  protected chooseTab(tab: string | null) {
    this.chosenTab.set(tab);
  }

  protected addUsual(food: Food) {
    if (!this.time() || this.adding().has(food.id)) return;
    const { unit, amount } = usualAmount(food);
    this.adding.update((adding) => new Set(adding).add(food.id));
    this.log
      .addFood({
        ...this.when(),
        foodId: food.id,
        ...(unit === GRAMS_UNIT ? { grams: amount } : { servingId: unit.id, servingCount: amount }),
      })
      .pipe(finalize(() => this.adding.update((adding) => new Set([...adding].filter((id) => id !== food.id)))))
      .subscribe({
        next: (entry) => this.added(entry),
        error: (err: HttpErrorResponse) => this.notices.error(saveError(err)),
      });
  }

  protected async openAmount(food: Food) {
    if (!this.time()) return;
    await this.openSheet(AmountSheetComponent, food.name, { food, ...this.when() });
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
    const query = this.query().trim().toLowerCase();
    if (query) return own && own.filter(({ name }) => name.toLowerCase().includes(query));
    if (this.tab() === 'all') return own;
    const listed = this.tab() === 'recent' ? this.foods.recent() : this.foods.frequent();
    const before = this.returning?.known;
    if (this.tab() !== 'recent' || !before) return listed;
    const known = new Set([...before, ...(listed ?? [])].map(({ id }) => id));
    return listed && [...(own ?? []).filter(({ id }) => !known.has(id)), ...listed];
  }

  private added(entry: LogEntry) {
    // The answer can come after the flow has closed, on the day then
    if (this.closed) {
      this.refreshRecent();
      return;
    }
    this.addedAny = true;
    // Back to the list for the next food (draft — Ivan to confirm)
    this.query.set('');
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
