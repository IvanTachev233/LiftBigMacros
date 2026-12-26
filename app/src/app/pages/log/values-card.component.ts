import { Component, computed, input } from '@angular/core';
import { Values } from '../../core/nutrition';
import { shown, shownKcal } from './amount';

/** Calories and macros of 100 g, a serving or a whole recipe, side by side on a card */
@Component({
  selector: 'app-values-card',
  template: `
    <dl class="reference">
      @for (value of shownValues(); track value.name) {
        <div>
          <dd><span class="num">{{ value.amount }}</span> {{ value.unit }}</dd>
          <dt>{{ value.name }}</dt>
        </div>
      }
    </dl>
  `,
  styles: `
    dl {
      display: grid;
      grid-template-columns: 1.4fr 1fr 1fr 1fr;
      gap: 10px;
      margin: 0;
      padding: 12px 16px 13px;
      border: 1px solid var(--line);
      border-radius: var(--radius-card);
      background: var(--surface);
    }

    dd,
    dt {
      margin: 0;
      font-size: var(--fs-caption);
      line-height: calc(18 / 13);
      white-space: nowrap;
      color: var(--text-2);
    }

    .num {
      font-size: var(--fs-num-row);
      font-weight: 600;
      line-height: calc(24 / 16);
      color: var(--text);
    }
  `,
  standalone: true,
})
export class ValuesCardComponent {
  readonly values = input.required<Values>();

  protected readonly shownValues = computed(() => {
    const { kcal, proteinG, fatG, carbsG } = this.values();
    return [
      { name: 'Calories', amount: shownKcal(kcal), unit: 'kcal' },
      { name: 'Protein', amount: shown(proteinG), unit: 'g' },
      { name: 'Fat', amount: shown(fatG), unit: 'g' },
      { name: 'Carbs', amount: shown(carbsG), unit: 'g' },
    ];
  });
}
