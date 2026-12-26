import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForward } from 'ionicons/icons';

export interface PastGoal {
  since: string;
  name: string;
  period: string;
  /** Null when no weigh-in is left to show them by */
  weights: string | null;
  result: string | null;
}

/** A goal from before the one that holds, which opens its own page */
@Component({
  selector: 'app-past-goal-row',
  template: `
    <a class="past-goal" [routerLink]="['/plan/goals', goal().since]">
      <span class="past-text">
        <span class="past-name">{{ goal().name }}</span>&ngsp;
        <span class="past-more">{{ goal().period }}</span>
      </span>&ngsp;
      @if (goal().weights) {
        <span class="past-figures">
          <span class="with-unit"><span class="num">{{ goal().weights }}</span> kg</span>&ngsp;
          <span class="past-more">{{ goal().result }}</span>
        </span>
      }
      <ion-icon name="chevron-forward" aria-hidden="true"></ion-icon>
    </a>
  `,
  styles: `
    :host {
      display: block;
    }

    .past-goal {
      display: flex;
      align-items: center;
      gap: 10px;
      min-height: 64px;
      box-sizing: border-box;
      padding: 10px 12px 10px 16px;
      color: var(--text);
      text-decoration: none;

      &:active {
        background: var(--surface-2);
      }

      ion-icon {
        flex: none;
        font-size: 16px;
        color: var(--text-2);
      }
    }

    .past-text {
      flex: 1;
      min-width: 0;
    }

    .past-name {
      display: block;
      font-size: var(--fs-body);
      font-weight: 500;
      line-height: calc(22 / 15);
    }

    .past-more {
      display: block;
      font-size: var(--fs-caption);
      line-height: calc(18 / 13);
      color: var(--text-2);
    }

    .past-figures {
      text-align: end;

      .num {
        font-size: var(--fs-num-row);
      }
    }
  `,
  standalone: true,
  imports: [IonicModule, RouterLink],
})
export class PastGoalRowComponent {
  readonly goal = input.required<PastGoal>();

  constructor() {
    addIcons({ chevronForward });
  }
}
