import { Component, computed, input } from '@angular/core';
import { EstimateState } from '../../core/expenditure.service';

const CLASSES: Record<EstimateState, string> = {
  ON_PAUSE: 'on-pause',
  UPDATING: 'updating',
  CONFIDENT: 'confident',
};

/** The marker of a state (Ivan's design, 2026-12-26), as the expenditure chart draws it. Its name belongs next to it */
@Component({
  selector: 'app-state-marker',
  template: `<span [class]="'marker ' + name()" aria-hidden="true"></span>`,
  styles: `
    .marker {
      display: inline-block;
      box-sizing: border-box;
      width: 16px;
      height: 16px;
      border: 2.5px solid var(--accent-text);
      border-radius: 50%;

      &.on-pause {
        border-radius: 0;
      }

      &.confident {
        background: var(--accent-text);
      }
    }
  `,
  standalone: true,
})
export class StateMarkerComponent {
  readonly state = input.required<EstimateState>();
  protected readonly name = computed(() => CLASSES[this.state()]);
}
