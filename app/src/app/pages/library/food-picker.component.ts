import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { IonicModule } from '@ionic/angular';
import { Food, FoodsService } from '../../core/foods.service';
import { loadError } from '../../core/save-error';
import { shownKcal } from '../log/amount';
import { LogSheet } from '../log/log-sheet';

/**
 * The user's foods, to choose one for a recipe; confirms with it. Closes as
 * 'new-food' for the page to open the form of a new one.
 * (wording: draft — Ivan to confirm)
 */
@Component({
  selector: 'app-food-picker',
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-button slot="start" class="btn-text cancel" fill="clear" (click)="close('cancel')">Cancel</ion-button>
        <h2>Add ingredient</h2>
      </ion-toolbar>
      <ion-toolbar>
        <ion-searchbar
          class="search-field"
          placeholder="Search your foods"
          aria-label="Search your foods"
          showClearButton="focus"
          [debounce]="0"
          [value]="query()"
          (ionInput)="query.set($any($event).detail.value ?? '')"
        ></ion-searchbar>
      </ion-toolbar>
    </ion-header>

    <ion-content>
      @if (foods(); as foods) {
        <div class="list-divided">
          @for (food of foods; track food.id) {
            <button type="button" class="row-button" (click)="close('confirm', food)">
              <span class="food-name">{{ food.name }}</span>
              <span class="food-kcal text-secondary">{{ shownKcal(food.per100g.kcal) }} kcal per 100 g</span>
            </button>
          } @empty {
            <p class="no-foods text-secondary">{{ query().trim() ? 'No foods match.' : 'No foods yet.' }}</p>
          }
        </div>
      } @else if (loadFailed()) {
        <div class="load-failed" role="alert">
          <p>{{ loadFailed() }}</p>
          <ion-button class="btn-secondary" (click)="load()">Try again</ion-button>
        </div>
      } @else {
        <ion-spinner class="block mx-auto mt-10" aria-label="Loading foods"></ion-spinner>
      }
    </ion-content>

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
      margin: 0 72px 0 0;
      font-size: var(--fs-heading);
      font-weight: 600;
      text-align: center;
    }

    .cancel {
      --padding-start: 0;
      width: 72px;
    }

    ion-content {
      --padding-start: var(--gutter);
      --padding-end: var(--gutter);
      --padding-bottom: 24px;
    }

    .row-button {
      min-height: 56px;
      padding: 10px 0;
    }

    .food-name {
      display: block;
      font-size: var(--fs-body);
      font-weight: 500;
      overflow-wrap: anywhere;
    }

    .no-foods,
    .load-failed {
      padding-top: 32px;
      text-align: center;
    }
  `,
  standalone: true,
  imports: [IonicModule],
})
export class FoodPickerComponent extends LogSheet implements OnInit {
  private foodsService = inject(FoodsService);

  protected readonly shownKcal = shownKcal;
  protected readonly query = signal('');
  protected readonly loadFailed = signal('');
  /** Null until loaded */
  protected readonly foods = computed<Food[] | null>(() => {
    const query = this.query().trim().toLowerCase();
    return this.foodsService.foods()?.filter(({ name }) => name.toLowerCase().includes(query)) ?? null;
  });

  ngOnInit() {
    this.load();
  }

  protected load() {
    this.loadFailed.set('');
    this.foodsService.load().subscribe({
      error: (err: HttpErrorResponse) => this.loadFailed.set(loadError(err)),
    });
  }
}
