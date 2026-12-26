import { Component, computed, input } from '@angular/core';
import { EstimateState } from '../../core/expenditure.service';

const CLASSES: Record<EstimateState, string> = {
  ON_PAUSE: 'on-pause',
  UPDATING: 'updating',
  CONFIDENT: 'confident',
};

/** The marker of a state (Ivan, 2026-12-24), as the expenditure chart draws it. Its name belongs next to it */
@Component({
  selector: 'app-state-marker',
  template: `<span [class]="'marker ' + name()" aria-hidden="true"></span>`,
  styles: `
    .marker {
      display: inline-block;
      box-sizing: border-box;
      width: 10px;
      height: 10px;
      border: 2px solid var(--text-2);
      border-radius: 50%;

      &.on-pause {
        border-radius: 0;
        background: var(--text-2);
      }

      &.confident {
        border-color: var(--accent-text);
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
