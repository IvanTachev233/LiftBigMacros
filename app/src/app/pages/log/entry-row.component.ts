import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input, output } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { LogEntry } from '../../core/food-log.service';
import { SwipeDeleteRowComponent } from '../../shared/ui/swipe-delete-row.component';
import { amountText, entryName, shownKcal } from './amount';
import { MacrosComponent } from './macros.component';

/** One line of the day: tap to change it, swipe to delete it; or, while selecting, tap to choose it */
@Component({
  selector: 'app-entry-row',
  template: `
    @if (selecting()) {
      <ion-item lines="none">
        <ion-checkbox
          class="round-check"
          labelPlacement="end"
          justify="start"
          [checked]="selected()"
          (ionChange)="choose.emit()"
        >
          <ng-container [ngTemplateOutlet]="content" />
        </ion-checkbox>
      </ion-item>
    } @else {
      <app-swipe-delete-row [label]="'Delete ' + name()" (delete)="delete.emit()">
        <ion-item button lines="none" [detail]="false" (click)="choose.emit()">
          <ng-container [ngTemplateOutlet]="content" />
        </ion-item>
      </app-swipe-delete-row>
    }

    <ng-template #content>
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
    </ng-template>
  `,
  styles: `
    :host {
      display: block;
    }

    ion-item {
      --background: var(--bg);
      --padding-start: 0;
      --inner-padding-end: 0;
      --min-height: 0;
    }

    // The entry as wide as the row allows, and wrapping: Ionic keeps a label on one line
    ion-checkbox {
      margin-inline-end: 0;

      &::part(label) {
        flex: 1;
        margin-block: 0;
        margin-inline-start: 14px;
        white-space: normal;
      }
    }

    .entry {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 2px 12px;
      align-items: baseline;
      width: 100%;
      padding: 11px 0;
    }

    .entry-name {
      font-size: var(--fs-body);
      font-weight: 500;
      line-height: calc(20 / 15);
      overflow-wrap: anywhere;
    }

    .entry-kcal {
      font-size: var(--fs-caption);
      color: var(--text-2);

      .num {
        font-size: var(--fs-num-row);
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
      font-size: var(--fs-caption);
      color: var(--text-2);
      overflow-wrap: anywhere;
    }
  `,
  standalone: true,
  imports: [IonicModule, NgTemplateOutlet, SwipeDeleteRowComponent, MacrosComponent],
})
export class EntryRowComponent {
  readonly entry = input.required<LogEntry>();
  /** Shows a checkbox instead of the row's own actions */
  readonly selecting = input(false);
  readonly selected = input(false);
  readonly choose = output<void>();
  readonly delete = output<void>();

  protected readonly name = computed(() => entryName(this.entry()));
  protected readonly kcal = computed(() => shownKcal(this.entry().kcal));
  // One without a name is already called Quick add
  protected readonly amount = computed(() => amountText(this.entry()) ?? (this.entry().name ? 'Quick add' : null));
}
