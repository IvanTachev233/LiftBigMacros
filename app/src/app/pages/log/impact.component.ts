import { Component, computed, input } from '@angular/core';
import { PartialValues, Values } from '../../core/nutrition';
import { TargetBarComponent } from '../../shared/ui/target-bar.component';
import { shown, shownKcal } from './amount';

const ROWS = [
  { key: 'kcal', name: 'Calories', colour: 'kcal', unit: 'kcal' },
  { key: 'proteinG', name: 'Protein', colour: 'protein', unit: 'g' },
  { key: 'fatG', name: 'Fat', colour: 'fat', unit: 'g' },
  { key: 'carbsG', name: 'Carbs', colour: 'carbs', unit: 'g' },
] as const;

/** What an amount adds to the day, against each target. (wording: draft — Ivan to confirm) */
@Component({
  selector: 'app-impact',
  template: `
    <div class="impact-head">
      <h2 class="heading-section">Impact on targets</h2>
      <span class="legend" aria-hidden="true">
        <span><span class="key before"></span>{{ beforeLabel() }}</span>
        <span><span class="key this"></span>This food</span>
      </span>
    </div>
    <ul>
      @for (row of rows(); track row.name) {
        <li>
          <span class="impact-name" aria-hidden="true">{{ row.name }}</span>
          <app-target-bar [before]="row.before" [value]="row.value" [target]="row.target" [colour]="row.colour" />
          <span class="impact-figures" aria-hidden="true"><span class="num">{{ row.after }}</span> / {{ row.of }}</span>
          <span class="visually-hidden">{{ row.spoken }}</span>
        </li>
      }
    </ul>
  `,
  styles: `
    .impact-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 4px 12px;
      margin-bottom: 8px;
    }

    .legend,
    .legend > span {
      display: flex;
      align-items: center;
      gap: 5px;
      font-size: var(--fs-axis);
      line-height: calc(16 / 12);
      color: var(--text-2);
    }

    .legend {
      gap: 12px;
    }

    .key {
      width: 8px;
      height: 8px;
      border-radius: 2px;

      &.before {
        background: var(--mid);
      }

      &.this {
        width: 16px;
        background: linear-gradient(
          90deg,
          var(--text) 25%,
          var(--macro-protein) 25% 50%,
          var(--macro-fat) 50% 75%,
          var(--macro-carbs) 75%
        );
      }
    }

    ul {
      margin: 0;
      padding: 8px 16px;
      border: 1px solid var(--line);
      border-radius: var(--radius-card);
      background: var(--surface);
      list-style: none;
    }

    li {
      display: grid;
      grid-template-columns: 58px minmax(0, 1fr) 104px;
      align-items: center;
      gap: 10px;
      min-height: 32px;
    }

    .impact-name {
      font-size: var(--fs-note);
    }

    .impact-figures {
      font-size: var(--fs-caption);
      text-align: end;
      white-space: nowrap;
      color: var(--text-2);

      .num {
        font-size: var(--fs-body);
        font-weight: 600;
        color: var(--text);
      }
    }
  `,
  standalone: true,
  imports: [TargetBarComponent],
})
export class ImpactComponent {
  /** The day without this food */
  readonly before = input.required<Values>();
  /** Null while the amount is refused; the day then stays as it was */
  readonly values = input.required<PartialValues | null>();
  readonly targets = input.required<Values>();
  readonly beforeLabel = input.required<string>();

  protected readonly rows = computed(() =>
    ROWS.map(({ key, name, colour, unit }) => {
      const before = this.before()[key];
      const value = this.values()?.[key] ?? 0;
      const target = this.targets()[key];
      const text = key === 'kcal' ? shownKcal : (grams: number) => shown(grams);
      const [after, of] = [text(before + value), text(target)];
      const spoken = `${name}: ${after} of ${of} ${unit} with this food, ${text(value)} of it from this food`;
      return { name, colour, before, value, target, after, of, spoken };
    }),
  );
}
