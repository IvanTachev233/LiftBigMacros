import { Component, computed, input } from '@angular/core';
import { Expenditure } from '../../core/expenditure.service';
import { MISSING_SHORT, kcalText } from './estimate-text';
import { TrendCardComponent } from './trend-card.component';

/** Average intake minus expenditure, now and over the last seven days. (wording and span: draft — Ivan to confirm) */
@Component({
  selector: 'app-energy-balance-card',
  template: `
    <app-trend-card
      kind="energy-balance"
      title="Energy balance"
      [values]="values()"
      [minSpan]="200"
      [figure]="now()?.kcal ?? null"
      [unit]="now()?.unit ?? ''"
      [empty]="empty()"
      [zero]="true"
    >
      @if (now()) {
        <span class="explained text-secondary">What you ate a day on average, minus your expenditure.</span>
      }
    </app-trend-card>
  `,
  styles: `
    .explained {
      margin-top: 8px;
    }
  `,
  standalone: true,
  imports: [TrendCardComponent],
})
export class EnergyBalanceCardComponent {
  readonly expenditure = input.required<Expenditure>();

  protected readonly values = computed(() => this.expenditure().days.map(({ energyBalanceKcal }) => energyBalanceKcal));
  protected readonly empty = computed(() => {
    const { missing } = this.expenditure();
    return missing ? MISSING_SHORT[missing] : 'No fully logged day in the last 7';
  });
  protected readonly now = computed(() => {
    const values = this.values();
    const balance = values.length ? values[values.length - 1] : null;
    if (balance === null) return null;
    const whole = Math.round(balance);
    const unit = whole === 0 ? 'kcal' : whole < 0 ? 'kcal deficit' : 'kcal surplus';
    return { kcal: kcalText(Math.abs(whole)), unit };
  });
}
