import { Component, computed, input } from '@angular/core';
import { PartialValues } from '../../core/nutrition';
import { shown, shownKcal } from './amount';

/** Calories for each gram, for a macro's share of them */
const KCAL_PER_G = { proteinG: 4, fatG: 9, carbsG: 4 };
const MACROS = [
  { id: 'protein', name: 'Protein', key: 'proteinG' },
  { id: 'fat', name: 'Fat', key: 'fatG' },
  { id: 'carbs', name: 'Carbs', key: 'carbsG' },
] as const;

/** Calories, then each macro with its share of them, in columns that keep their place while an amount is typed */
@Component({
  selector: 'app-summary',
  template: `
    <div class="summary-kcal">
      <span class="num">{{ kcal() }}</span>
      <span class="text-secondary">kcal</span>
      <span class="text-secondary">Share of kcal</span>
    </div>
    @for (macro of macros(); track macro.id) {
      <div class="summary-macro">
        <span class="grams"><span class="num">{{ macro.grams }}</span>{{ macro.known ? ' g' : '' }}</span>
        <span class="text-secondary macro-name"
          ><span class="swatch" [class]="macro.id" aria-hidden="true"></span>{{ macro.name }}</span
        >
        <span class="text-secondary">{{ macro.share }}</span>
      </div>
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: 1.45fr 1fr 1fr 1fr;
      align-items: end;
      gap: 8px;
    }

    div {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }

    .text-secondary {
      white-space: nowrap;
    }

    .summary-kcal .num {
      font-size: var(--fs-num-large);
      font-weight: 600;
      line-height: calc(40 / 34);
    }

    .grams {
      font-size: var(--fs-caption);
      white-space: nowrap;
      color: var(--text-2);

      .num {
        font-size: var(--fs-num-card);
        font-weight: 600;
        line-height: calc(28 / 20);
        color: var(--text);
      }
    }

    .macro-name {
      display: flex;
      align-items: center;
      gap: 5px;
    }

    .swatch {
      flex: none;
      width: 8px;
      height: 8px;
      border-radius: 2px;

      &.protein {
        background: var(--macro-protein);
      }

      &.fat {
        background: var(--macro-fat);
      }

      &.carbs {
        background: var(--macro-carbs);
      }
    }
  `,
  standalone: true,
})
export class SummaryComponent {
  /** Null while there are none to show */
  readonly values = input.required<PartialValues | null>();

  protected readonly kcal = computed(() => {
    const values = this.values();
    return values ? shownKcal(values.kcal) : '–';
  });
  protected readonly macros = computed(() => {
    const values = this.values();
    return MACROS.map(({ id, name, key }) => {
      const grams = values?.[key] ?? null;
      const share = grams !== null && values!.kcal > 0 ? (grams * KCAL_PER_G[key]) / values!.kcal : null;
      return {
        id,
        name,
        grams: grams === null ? '–' : shown(grams, grams >= 1000 ? 0 : 1),
        known: grams !== null,
        share: share === null ? '–' : `${Math.round(share * 100)}%`,
      };
    });
  });
}
