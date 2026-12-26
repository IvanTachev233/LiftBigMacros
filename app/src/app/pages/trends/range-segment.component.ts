import { Component, model } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { CHART_RANGES, ChartRange, RANGE_NAMES } from './chart-range';

/** Chooses how far back a chart goes */
@Component({
  selector: 'app-range-segment',
  template: `
    <ion-segment aria-label="Range" [value]="range()" (ionChange)="range.set($any($event).detail.value)">
      @for (option of ranges; track option) {
        <ion-segment-button [value]="option">
          <ion-label>
            <span aria-hidden="true">{{ option }}</span>
            <span class="visually-hidden">{{ names[option] }}</span>
          </ion-label>
        </ion-segment-button>
      }
    </ion-segment>
  `,
  styles: `
    ion-segment {
      margin: 16px 0 28px;
    }

    // Six of them on a narrow phone
    ion-segment-button {
      --padding-start: 0;
      --padding-end: 0;
      min-width: 0;

      // global.scss gives every span the text colour
      span {
        color: inherit;
      }
    }
  `,
  standalone: true,
  imports: [IonicModule],
})
export class RangeSegmentComponent {
  readonly range = model.required<ChartRange>();

  protected readonly ranges = CHART_RANGES;
  protected readonly names = RANGE_NAMES;
}
