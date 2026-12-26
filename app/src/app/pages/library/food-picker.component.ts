import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { IonicModule } from '@ionic/angular';
import { forkJoin } from 'rxjs';
import { Food, FoodsService } from '../../core/foods.service';
import { loadError } from '../../core/save-error';
import { ChipGroupComponent } from '../../shared/ui/chip-group.component';
import { AddedBarComponent } from '../log/added-bar.component';
import { shownKcal, usualAmount } from '../log/amount';
import { FoodRow, FoodRowsComponent, countOf } from '../log/food-rows.component';
import { LogSheet } from '../log/log-sheet';

/** What the picker needs of the recipe */
export interface PickedFoods {
  /** Adds an ingredient with the food's usual amount, and gives its id */
  add: (food: Food) => number;
  takeBack: (ingredient: number) => void;
  isFull: () => boolean;
}

/**
 * The user's foods, to add one after another to a recipe. Closes as 'new-food'
 * for the page to open the form of a new one.
 * (wording: draft — Ivan to confirm)
 */
@Component({
  selector: 'app-food-picker',
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-button slot="start" class="btn-text done" fill="clear" (click)="close('cancel')">Done</ion-button>
        <h2>Add ingredient</h2>
      </ion-toolbar>
      <ion-toolbar>
        <ion-searchbar
          class="search-field"
          placeholder="Search foods"
          aria-label="Search foods"
          showClearButton="focus"
          [debounce]="0"
          [value]="query()"
          (ionInput)="query.set($any($event).detail.value ?? '')"
        ></ion-searchbar>
        <app-chip-group
          class="compact"
          label="Lists"
          [options]="tabs"
          [value]="query().trim() ? null : tab()"
          (valueChange)="chooseTab($event)"
        />
      </ion-toolbar>
    </ion-header>

    <ion-content>
      @if (rows(); as rows) {
        @if (isFull()) {
          <p class="full text-secondary" role="status">This recipe has as many foods as it can.</p>
        }
        @if (rows.length) {
          <app-food-rows [rows]="rows" [counts]="counts()" [full]="isFull()" />
        } @else {
          <p class="no-foods text-secondary">{{ query().trim() ? 'No food with that name.' : 'No foods yet.' }}</p>
        }
      } @else if (loadFailed()) {
        <div class="load-failed" role="alert">
          <p>{{ loadFailed() }}</p>
          <ion-button class="btn-secondary" (click)="load()">Try again</ion-button>
        </div>
      } @else {
        <ion-spinner class="block mx-auto mt-10" aria-label="Loading foods"></ion-spinner>
      }
    </ion-content>

    <app-added-bar [count]="added().length" [kcal]="addedKcal()" (undo)="undo()" />
    <ion-footer class="action-bar stacked ion-no-border">
      <ion-button class="btn-secondary new-food" expand="block" (click)="close('new-food')">New food</ion-button>
    </ion-footer>
  `,
  styles: `
    ion-toolbar {
      --background: var(--bg);
      --padding-start: var(--gutter);
      --padding-end: var(--gutter);
    }

    // Centred on the screen, whatever the width of the button beside it
    h2 {
      position: absolute;
      inset: 0 84px;
      display: grid;
      place-content: center;
      margin: 0;
      font-size: var(--fs-heading);
      font-weight: 600;
      text-align: center;
    }

    .done {
      --padding-start: 0;
      --color: var(--text);
    }

    app-chip-group {
      display: block;
      margin: 8px 0;
    }

    ion-content {
      --padding-start: var(--gutter);
      --padding-end: var(--gutter);
      --padding-bottom: 12px;
    }

    .full {
      margin: 8px 0;
    }

    .no-foods,
    .load-failed {
      padding-top: 40px;
      text-align: center;
    }
  `,
  standalone: true,
  imports: [IonicModule, AddedBarComponent, ChipGroupComponent, FoodRowsComponent],
})
export class FoodPickerComponent extends LogSheet implements OnInit, PickedFoods {
  private foods = inject(FoodsService);

  add!: PickedFoods['add'];
  takeBack!: PickedFoods['takeBack'];
  isFull!: PickedFoods['isFull'];

  protected readonly tabs = [
    { value: 'recent', label: 'Recent' },
    { value: 'frequent', label: 'Frequent' },
    { value: 'all', label: 'All foods' },
  ];
  private readonly chosenTab = signal<string | null>(null);
  protected readonly tab = computed(() => this.chosenTab() ?? (this.foods.recent()?.length === 0 ? 'all' : 'recent'));
  protected readonly query = signal('');
  protected readonly loadFailed = signal('');

  /** In the order they were added, for the count on each plus and for Undo */
  protected readonly added = signal<{ ingredient: number; food: string; kcal: number }[]>([]);
  protected readonly counts = computed(() => countOf(this.added().map(({ food }) => food)));
  protected readonly addedKcal = computed(() => shownKcal(this.added().reduce((sum, { kcal }) => sum + kcal, 0)));

  /** Null until loaded */
  protected readonly rows = computed(() => {
    const query = this.query().trim().toLowerCase();
    // A search looks through all of them
    const foods = query ? this.foods.foods() : this.listed();
    return foods?.filter(({ name }) => name.toLowerCase().includes(query)).map((food) => this.rowOf(food)) ?? null;
  });

  ngOnInit() {
    this.load();
  }

  protected load() {
    this.loadFailed.set('');
    // The recents of the last time are right, and asking again could move the rows
    const recent = this.foods.recent() ? [] : [this.foods.loadRecent()];
    forkJoin([this.foods.load(), ...recent]).subscribe({
      error: (err: HttpErrorResponse) => this.loadFailed.set(loadError(err)),
    });
  }

  /** Its list in place of what was searched for */
  protected chooseTab(tab: string | null) {
    this.chosenTab.set(tab);
    this.query.set('');
  }

  protected undo() {
    const last = this.added()[this.added().length - 1];
    this.takeBack(last.ingredient);
    this.added.update((added) => added.slice(0, -1));
  }

  private listed(): Food[] | null {
    if (this.tab() === 'all') return this.foods.foods();
    return this.tab() === 'recent' ? this.foods.recent() : this.foods.frequent();
  }

  private rowOf(food: Food): FoodRow {
    const { text, kcal } = usualAmount(food);
    const add = () => {
      if (this.isFull()) return;
      this.added.update((added) => [...added, { ingredient: this.add(food), food: food.id, kcal }]);
    };
    return { id: food.id, name: food.name, usual: text, kcal: shownKcal(kcal), addUsual: add, open: add };
  }
}
