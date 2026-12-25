import { Component, computed, input, output } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { LogEntry } from '../../core/food-log.service';
import { SwipeDeleteRowComponent } from '../../shared/ui/swipe-delete-row.component';
import { amountText, entryName, shownKcal } from './amount';
import { MacrosComponent } from './macros.component';

/** One line of the day: tap to change it, swipe to delete it */
@Component({
  selector: 'app-entry-row',
  template: `
    <app-swipe-delete-row [label]="'Delete ' + name()" (delete)="delete.emit()">
      <ion-item button lines="none" [detail]="false" (click)="choose.emit()">
        <div class="entry">
          <span class="entry-name">{{ name() }}</span>
          <span class="entry-kcal"><span class="num">{{ kcal() }}</span> kcal</span>
          <span class="entry-details">
            @if (amount(); as amount) {
              <span class="entry-amount">{{ amount }}</span>
            }
            <app-macros [values]="entry()" />
          </span>
        </div>
      </ion-item>
    </app-swipe-delete-row>
  `,
  styles: `
    :host {
      display: block;
    }

    ion-item {
      --background: var(--bg);
      --padding-start: 0;
      --inner-padding-end: 0;
      --min-height: 56px;
    }

    .entry {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 2px 12px;
      align-items: baseline;
      width: 100%;
      padding: 8px 0;
    }

    .entry-name {
      font-size: 15px;
      font-weight: 500;
      overflow-wrap: anywhere;
    }

    .entry-kcal {
      font-size: 12px;
      color: var(--text-2);

      .num {
        font-size: 19px;
        font-weight: 600;
      }
    }

    .entry-details {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      grid-column: 1 / -1;
      gap: 0 12px;
    }

    .entry-amount {
      font-size: 13px;
      color: var(--text-2);
      overflow-wrap: anywhere;
    }
  `,
  standalone: true,
  imports: [IonicModule, SwipeDeleteRowComponent, MacrosComponent],
})
export class EntryRowComponent {
  readonly entry = input.required<LogEntry>();
  readonly choose = output<void>();
  readonly delete = output<void>();

  protected readonly name = computed(() => entryName(this.entry()));
  protected readonly kcal = computed(() => shownKcal(this.entry().kcal));
  // One without a name is already called Quick add
  protected readonly amount = computed(() => amountText(this.entry()) ?? (this.entry().name ? 'Quick add' : null));
}
