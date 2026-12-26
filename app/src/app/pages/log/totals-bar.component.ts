import { Component, computed, input } from '@angular/core';
import { Values } from '../../core/nutrition';
import { shown, shownKcal } from './amount';

/**
 * The day's calories, one bar split by the calories each macro brings, and the
 * grams of each. Colours only link a figure to its part of the bar.
 */
@Component({
  selector: 'app-totals-bar',
  template: `
    <p class="totals-kcal">
      <span class="num">{{ kcal() }}</span> kcal
    </p>
    <div class="split" aria-hidden="true">
      @for (macro of macros(); track macro.id) {
        @if (macro.kcal > 0) {
          <span [class]="macro.id" [style.flex-grow]="macro.kcal"></span>
        }
      }
    </div>
    <ul>
      @for (macro of macros(); track macro.id) {
        <li class="totals-macro">
          <span class="swatch" [class]="macro.id" aria-hidden="true"></span>
          {{ macro.name }}
          <span class="grams"><span class="num">{{ macro.grams }}</span> g</span>
        </li>
      }
    </ul>
  `,
  styles: `
    .totals-kcal {
      margin: 0;
      color: var(--text-2);

      .num {
        font-size: var(--fs-num-large);
        font-weight: 600;
        line-height: calc(46 / 34);
        color: var(--text);
      }
    }

    // The empty track shows while there is nothing to split
    .split {
      display: flex;
      gap: 3px;
      height: 10px;
      margin: 4px 0 10px;
      overflow: hidden;
      border-radius: 5px;

      &:not(:has(span)) {
        background: var(--track);
      }

      span {
        flex-basis: 0;
        min-width: 2px;
      }
    }

    .protein {
      background: var(--macro-protein);
    }

    .fat {
      background: var(--macro-fat);
    }

    .carbs {
      background: var(--macro-carbs);
    }

    ul {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 4px 12px;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    li {
      font-size: var(--fs-caption);
      color: var(--text-2);

      .num {
        font-size: var(--fs-num-row);
        font-weight: 600;
      }
    }

    .swatch {
      display: inline-block;
      width: 8px;
      height: 8px;
      border-radius: 2px;
    }
  `,
  standalone: true,
})
export class TotalsBarComponent {
  readonly totals = input.required<Values>();

  protected readonly kcal = computed(() => shownKcal(this.totals().kcal));
  protected readonly macros = computed(() => {
    const { proteinG, fatG, carbsG } = this.totals();
    return [
      { id: 'protein', name: 'Protein', grams: shown(proteinG), kcal: proteinG * 4 },
      { id: 'fat', name: 'Fat', grams: shown(fatG), kcal: fatG * 9 },
      { id: 'carbs', name: 'Carbs', grams: shown(carbsG), kcal: carbsG * 4 },
    ];
  });
}
