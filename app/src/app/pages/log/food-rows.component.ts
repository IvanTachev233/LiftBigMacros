import { Component, input } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { add, checkmark } from 'ionicons/icons';

/** A food, a recipe or a product in a list to add from */
export interface FoodRow {
  id: string;
  name: string;
  /** What one tap adds, and its calories */
  usual: string;
  kcal: string;
  addUsual: () => void;
  /** What a tap on the row does, beside its plus */
  open: () => void;
}

/** Rows with a plus, which shows how often each was added */
@Component({
  selector: 'app-food-rows',
  template: `
    <div class="list-divided">
      @for (row of rows(); track row.id) {
        <div class="food-row">
          <button type="button" class="row-button" [disabled]="full()" (click)="row.open()">
            <span class="food-name">{{ row.name }}</span>
            <span class="food-usual text-secondary">
              {{ row.usual }} <span class="food-kcal"><span class="num">{{ row.kcal }}</span> kcal</span>
            </span>
          </button>
          <button
            type="button"
            class="add-food"
            [class.added]="count(row)"
            [attr.aria-label]="plusLabel(row)"
            [disabled]="full() || adding().has(row.id)"
            (click)="row.addUsual()"
          >
            <span aria-hidden="true">
              @if (count(row) > 1) {
                ×{{ count(row) }}
              } @else {
                <ion-icon [name]="count(row) ? 'checkmark' : 'add'"></ion-icon>
              }
            </span>
          </button>
        </div>
      }
    </div>
  `,
  styles: `
    .food-row {
      display: flex;
      align-items: stretch;
      gap: 8px;
      min-height: 66px;
    }

    .row-button {
      min-width: 0;
      padding: 10px 0;
    }

    .food-name {
      display: block;
      font-size: var(--fs-body);
      font-weight: 500;
      line-height: calc(20 / 15);
      overflow-wrap: anywhere;
    }

    .food-usual {
      display: block;
      margin-top: 2px;
    }

    .food-kcal {
      margin-inline-start: 8px;
      white-space: nowrap;

      .num {
        font-size: var(--fs-body);
        font-weight: 600;
        color: var(--text);
      }
    }

    // The whole end of the row; its circle ends at the margin
    .add-food {
      display: grid;
      flex-shrink: 0;
      place-items: center;
      width: 48px;
      margin-inline-end: -8px;
      padding: 0;
      border: 0;
      background: none;
      cursor: pointer;

      > span {
        display: grid;
        place-items: center;
        width: 32px;
        height: 32px;
        border-radius: 50%;
        background: var(--surface-2);
        color: var(--accent-text);
        font-size: 18px;
      }

      &.added > span {
        background: var(--text);
        color: var(--bg);
        font-size: var(--fs-note);
        font-weight: 600;
        font-variant-numeric: tabular-nums;
      }

      &:disabled {
        opacity: 0.5;
      }
    }
  `,
  standalone: true,
  imports: [IonicModule],
})
export class FoodRowsComponent {
  readonly rows = input.required<FoodRow[]>();
  /** How often each was added while the list is open, by id */
  readonly counts = input.required<ReadonlyMap<string, number>>();
  /** What has a request running, which can't be added again until it ends */
  readonly adding = input<ReadonlySet<string>>(new Set());
  /** Nothing more can be added */
  readonly full = input(false);

  constructor() {
    addIcons({ add, checkmark });
  }

  protected count({ id }: FoodRow): number {
    return this.counts().get(id) ?? 0;
  }

  protected plusLabel(row: FoodRow): string {
    const count = this.count(row);
    const added = `${row.name}, added ${count} ${count === 1 ? 'time' : 'times'}. Add another`;
    return count ? added : `Add ${row.name}, ${row.usual}`;
  }
}

/** How often each id is in the list, for the rows' counts */
export function countOf(ids: readonly (string | null)[]): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  for (const id of ids) if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  return counts;
}
