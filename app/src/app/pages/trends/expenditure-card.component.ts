import { Component, computed, input } from '@angular/core';
import { Expenditure } from '../../core/expenditure.service';
import { MISSING_SHORT, STATE_NAMES, kcalText, rangeText } from './estimate-text';
import { StateMarkerComponent } from './state-marker.component';
import { TrendCardComponent } from './trend-card.component';

/** The estimate now with its state and range, and over the last seven days; opens its chart. (wording and span: draft — Ivan to confirm) */
@Component({
  selector: 'app-expenditure-card',
  template: `
    <app-trend-card
      kind="expenditure"
      title="Expenditure"
      link="/trends/expenditure"
      [values]="values()"
      [minSpan]="200"
      [figure]="now()?.kcal ?? null"
      unit="kcal"
      [empty]="empty()"
      [accent]="true"
    >
      @if (now(); as now) {
        <span class="estimate-state">
          <app-state-marker [state]="now.state" />
          {{ now.name }} <span class="range"><span class="num">{{ now.range }}</span> kcal</span>
        </span>
      }
    </app-trend-card>
  `,
  styles: `
    .estimate-state {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-top: 8px;
      font-size: var(--fs-caption);
      color: var(--text-2);

      .num {
        font-size: var(--fs-num-inline);
        color: var(--text-2);
      }
    }

    .range {
      margin-inline-start: auto;
      color: var(--text-2);
    }
  `,
  standalone: true,
  imports: [TrendCardComponent, StateMarkerComponent],
})
export class ExpenditureCardComponent {
  readonly expenditure = input.required<Expenditure>();

  protected readonly values = computed(() => this.expenditure().days.map(({ estimateKcal }) => estimateKcal));
  protected readonly empty = computed(() => MISSING_SHORT[this.expenditure().missing ?? 'WEIGH_IN']);
  protected readonly now = computed(() => {
    const { days } = this.expenditure();
    if (!days.length) return null;
    const day = days[days.length - 1];
    return { kcal: kcalText(day.estimateKcal), range: rangeText(day), state: day.state, name: STATE_NAMES[day.state] };
  });
}
