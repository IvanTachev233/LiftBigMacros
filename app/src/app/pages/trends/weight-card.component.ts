import { Component, computed, input } from '@angular/core';
import { TrendDay } from '../../core/weigh-ins.service';
import { TrendCardComponent } from './trend-card.component';
import { weightText } from './weight-text';

/** The trend weight now and over the last seven days; opens the weight chart. (wording and span: draft — Ivan to confirm) */
@Component({
  selector: 'app-weight-card',
  template: `
    <app-trend-card
      kind="weight"
      title="Weight trend"
      link="/trends/weight"
      [values]="values()"
      [minSpan]="0.5"
      [figure]="now()"
      unit="kg"
      empty="No weigh-ins yet"
    />
  `,
  standalone: true,
  imports: [TrendCardComponent],
})
export class WeightCardComponent {
  readonly trend = input.required<TrendDay[]>();

  protected readonly values = computed(() => this.trend().map(({ trendWeightKg }) => trendWeightKg));
  protected readonly now = computed(() => {
    const values = this.values();
    return values.length ? weightText(values[values.length - 1]) : null;
  });
}
