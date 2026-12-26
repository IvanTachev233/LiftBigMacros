import { Component, WritableSignal, computed, signal } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { add } from 'ionicons/icons';
import { foodValue } from '../../core/nutrients';
import { BottomSheetComponent } from '../../shared/ui/bottom-sheet.component';
import { LogSheet } from '../log/log-sheet';
import { CardData, cardView, figureText } from './card-view';
import { CARD_SETS, CardGroup, addCard } from './layout';

/** The cards that aren't on the Dashboard; each tap adds one, and the sheet stays open for more */
@Component({
  selector: 'app-add-card-sheet',
  template: `
    <app-bottom-sheet title="Add card">
      <ion-searchbar
        class="search-field"
        aria-label="Search cards"
        placeholder="Search cards and nutrients"
        [debounce]="0"
        (ionInput)="query.set($any($event).detail.value ?? '')"
      ></ion-searchbar>
      <div class="sets">
        @for (set of sets(); track set.name) {
          <h3 class="eyebrow">{{ set.name }}</h3>
          <ul class="list-divided">
            @for (card of set.cards; track card.id) {
              <li>
                <span class="card-name">{{ card.title }}</span>&ngsp;
                <span class="text-secondary">{{ card.today }}</span>
                <button type="button" [attr.aria-label]="'Add ' + card.title" (click)="add(card.id)">
                  <ion-icon name="add" aria-hidden="true"></ion-icon>
                </button>
              </li>
            }
          </ul>
        } @empty {
          <p class="none text-secondary" role="status">No card with that name.</p>
        }
      </div>
    </app-bottom-sheet>
  `,
  styles: `
    // One height, or the sheet would jump with every letter typed
    .sets {
      height: 58vh;
      margin: -8px -12px 0 0;
      padding-inline-end: 12px;
      overflow-y: auto;
    }

    .eyebrow {
      margin: 18px 0 0;

      &:first-child {
        margin-top: 0;
      }
    }

    ul {
      margin: 0;
      padding: 0;
      list-style: none;
    }

    li {
      display: flex;
      align-items: center;
      gap: 6px;
      min-height: 56px;
    }

    .card-name {
      flex: 1;
    }

    button {
      display: grid;
      place-items: center;
      width: var(--tap);
      height: var(--tap);
      margin-inline-end: -12px;
      border: 0;
      background: none;
      color: var(--text);
      font-size: 24px;
    }

    .none {
      margin: 28px 0;
      text-align: center;
    }
  `,
  standalone: true,
  imports: [IonicModule, BottomSheetComponent],
})
export class AddCardSheetComponent extends LogSheet {
  /** The editor's order, which it changes */
  layout!: WritableSignal<CardGroup[]>;
  data!: CardData;

  protected readonly query = signal('');
  protected readonly sets = computed(() => {
    const query = this.query().trim().toLowerCase();
    const used = new Set(this.layout().reduce<string[]>((all, { cards }) => [...all, ...cards], []));
    return CARD_SETS.map(({ name, cards }) => ({
      name,
      cards: cards
        .filter(({ id, title }) => !used.has(id) && title.toLowerCase().includes(query))
        .map((card) => ({ ...card, today: this.todayOf(card.id) })),
    })).filter(({ cards }) => cards.length);
  });

  constructor() {
    super();
    addIcons({ add });
  }

  protected add(card: string) {
    this.layout.update((groups) => addCard(groups, card));
  }

  /** What was eaten of it today, for a nutrient */
  private todayOf(id: string): string {
    const view = foodValue(id) && this.data.nutrition?.foods ? cardView(id, this.data) : null;
    return !view || view.figure === '–' ? '' : figureText(view);
  }
}
