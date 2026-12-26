import { Component, computed, input } from '@angular/core';
import { Values } from '../../core/nutrition';
import { TargetBarComponent } from '../../shared/ui/target-bar.component';
import { shown, shownKcal } from './amount';

/**
 * The day's calories and the grams of each macro, against the targets when
 * there are some. Without them one bar is split by the calories each macro
 * brings. Colours only link a figure to its bar.
 */
@Component({
  selector: 'app-totals-bar',
  template: `
    <p class="totals-kcal">
      <span class="num">{{ kcal() }}</span>
      @if (targets(); as targets) {
        / <span class="num target">{{ shownKcal(targets.kcal) }}</span>
      }
      kcal
    </p>
    @if (targets(); as targets) {
      <app-target-bar [value]="totals().kcal" [target]="targets.kcal" />
    } @else {
      <div class="split" aria-hidden="true">
        @for (macro of macros(); track macro.id) {
          @if (macro.kcal > 0) {
            <span [class]="macro.id" [style.flex-grow]="macro.kcal"></span>
          }
        }
      </div>
    }
    <ul>
      @for (macro of macros(); track macro.id) {
        <li class="totals-macro">
          <span class="macro-name"><span class="swatch" [class]="macro.id" aria-hidden="true"></span>{{ macro.name }}</span>&ngsp;
          <span class="grams">
            <span class="num">{{ shown(macro.grams) }}</span>
            @if (macro.target !== null) {
              / {{ shown(macro.target) }}
            }
            g
          </span>
          @if (macro.target !== null) {
            <app-target-bar [value]="macro.grams" [target]="macro.target" [colour]="macro.id" />
          }
        </li>
      }
    </ul>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 14px;
      padding: 12px 16px 18px;
      border: 1px solid var(--line);
      border-radius: var(--radius-card);
      background: var(--surface);
    }

    .totals-kcal {
      margin: 0;
      color: var(--text-2);

      .num {
        font-size: var(--fs-num-large);
        font-weight: 600;
        line-height: calc(44 / 34);
        color: var(--text);
      }

      .target {
        font-size: var(--fs-num-row);
        color: var(--text-2);
      }
    }

    // The empty track shows while there is nothing to split
    .split {
      display: flex;
      gap: 3px;
      height: 10px;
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
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 14px;
      margin: 0;
      padding: 0;
      list-style: none;

      // "124.9 / 175 g" stays on one line on a phone 360 px wide
      @media (max-width: 379px) {
        gap: 8px;
      }
    }

    .macro-name {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: var(--fs-caption);
      line-height: calc(16 / 13);
      color: var(--text-2);
    }

    .grams {
      display: block;
      margin-top: 4px;
      font-size: var(--fs-caption);
      line-height: calc(20 / 13);
      white-space: nowrap;
      color: var(--text-2);

      .num {
        font-size: var(--fs-num-row);
        font-weight: 600;
        color: var(--text);

        @media (max-width: 379px) {
          font-size: var(--fs-note);
        }
      }
    }

    li app-target-bar {
      --bar-height: 6px;
      margin-top: 8px;
    }

    .swatch {
      width: 8px;
      height: 8px;
      border-radius: 2px;
    }
  `,
  standalone: true,
  imports: [TargetBarComponent],
})
export class TotalsBarComponent {
  readonly totals = input.required<Values>();
  /** Null without a goal */
  readonly targets = input<Values | null>(null);

  protected readonly shown = shown;
  protected readonly shownKcal = shownKcal;
  protected readonly kcal = computed(() => shownKcal(this.totals().kcal));
  protected readonly macros = computed(() => {
    const { proteinG, fatG, carbsG } = this.totals();
    const targets = this.targets();
    return [
      { id: 'protein' as const, name: 'Protein', grams: proteinG, kcal: proteinG * 4, target: targets && targets.proteinG },
      { id: 'fat' as const, name: 'Fat', grams: fatG, kcal: fatG * 9, target: targets && targets.fatG },
      { id: 'carbs' as const, name: 'Carbs', grams: carbsG, kcal: carbsG * 4, target: targets && targets.carbsG },
    ];
  });
}
