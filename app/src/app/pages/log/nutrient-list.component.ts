import { Component, computed, input, signal } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronDown } from 'ionicons/icons';
import { NUTRIENTS, NUTRIENT_GROUPS, NutrientName, Nutrients } from '../../core/nutrients';
import { PartialValues, Values } from '../../core/nutrition';
import { TargetBarComponent } from '../../shared/ui/target-bar.component';
import { shown, shownKcal } from './amount';

const MACROS = [
  { key: 'proteinG', label: 'Protein', colour: 'protein' },
  { key: 'fatG', label: 'Fat', colour: 'fat' },
  { key: 'carbsG', label: 'Carbs', colour: 'carbs' },
] as const;

interface Row {
  id: string;
  label: string;
  value: string;
  unit: string;
  /** Its target and share of it; null without one */
  of: { amount: number; target: number; shown: string; percent: string } | null;
  colour: 'kcal' | 'protein' | 'fat' | 'carbs' | 'other';
  atLeast: boolean;
}

/** Whole from 100, one decimal below, two below 0.1. A little is never shown as nothing */
export function shownNutrient(value: number): string {
  if (value > 0 && value < 0.01) return '<0.01';
  return shown(value, value >= 100 ? 0 : value < 0.1 ? 2 : 1);
}

/**
 * The calories, macros and nutrients of an amount in the groups of the design.
 * Those without a value are listed apart, as unknown is not 0.
 * (wording: draft — Ivan to confirm)
 */
@Component({
  selector: 'app-nutrient-list',
  template: `
    @for (group of groups(); track group.name) {
      <section>
        <h2 class="heading-section">{{ group.name }}</h2>
        <ul class="rows">
          @for (row of group.rows; track row.id) {
            <li>
              <span class="line">
                <span class="nutrient-name">{{ row.label }}</span>
                <span class="amount">
                  {{ row.atLeast ? 'at least ' : '' }}<span class="num">{{ row.value }}</span>
                  {{ row.of ? '/ ' + row.of.shown + ' ' : '' }}{{ row.unit }}
                </span>
                <span class="share">
                  @if (row.of) {
                    <span class="num">{{ row.of.percent }}</span>
                  } @else {
                    No target
                  }
                </span>
              </span>
              @if (row.of) {
                <app-target-bar [value]="row.of.amount" [target]="row.of.target" [colour]="row.colour" />
              }
            </li>
          }
        </ul>
      </section>
    }
    @if (missing().length) {
      <div class="rows no-data">
        <button type="button" class="no-data-toggle" [attr.aria-expanded]="open()" (click)="open.set(!open())">
          No data for {{ missing().length }} {{ missing().length === 1 ? 'nutrient' : 'nutrients' }}
          <ion-icon name="chevron-down" aria-hidden="true"></ion-icon>
        </button>
        @if (open()) {
          <ul>
            @for (nutrient of missing(); track nutrient.name) {
              <li class="missing"><span>{{ nutrient.label }}</span><span aria-hidden="true">–</span></li>
            }
          </ul>
        }
      </div>
    }
  `,
  styles: `
    .heading-section {
      margin: 26px 0 10px;
    }

    .rows {
      margin: 0;
      padding: 0;
      overflow: hidden;
      border: 1px solid var(--line);
      border-radius: var(--radius-card);
      background: var(--surface);
      list-style: none;

      > li {
        padding: 13px 16px 14px;

        + li {
          border-top: 1px solid var(--line);
        }
      }
    }

    .line {
      display: flex;
      align-items: baseline;
      gap: 8px;
      font-size: var(--fs-caption);
      line-height: calc(22 / 13);
      color: var(--text-2);
    }

    .nutrient-name {
      flex: 1;
      min-width: 0;
      font-size: var(--fs-body);
      font-weight: 500;
      color: var(--text);
    }

    .amount,
    .share {
      white-space: nowrap;

      .num {
        font-size: var(--fs-num-row);
        font-weight: 600;
        color: var(--text);
      }
    }

    .share {
      min-width: 40px;
      text-align: end;

      .num {
        font-size: var(--fs-body);
      }
    }

    app-target-bar {
      --bar-height: 8px;
      margin-top: 9px;
    }

    .no-data {
      margin-top: 24px;

      ul {
        margin: 0;
        padding: 0;
        list-style: none;
      }
    }

    .no-data-toggle {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      min-height: 56px;
      padding: 0 16px;
      border: 0;
      background: none;
      color: var(--text);
      font: 500 var(--fs-body) / calc(20 / 15) var(--font-ui);
      text-align: start;
      cursor: pointer;

      &:focus-visible {
        outline-offset: -2px;
      }

      ion-icon {
        font-size: 18px;
        color: var(--text-2);
      }

      &[aria-expanded='true'] ion-icon {
        transform: rotate(180deg);
      }
    }

    .missing {
      display: flex;
      justify-content: space-between;
      padding: 11px 16px;
      border-top: 1px solid var(--line);
      color: var(--text-2);
    }
  `,
  standalone: true,
  imports: [IonicModule, TargetBarComponent],
})
export class NutrientListComponent {
  readonly values = input.required<PartialValues>();
  readonly nutrients = input.required<Nutrients>();
  /** Those whose value is "at least", as a food in it has none */
  readonly incomplete = input<readonly NutrientName[]>([]);
  readonly targets = input<Values | null>(null);

  protected readonly open = signal(false);
  protected readonly missing = computed(() => NUTRIENTS.filter(({ name }) => this.nutrients()[name] === undefined));

  protected readonly groups = computed(() => {
    const values = this.values();
    const targets = this.targets();
    const of = (amount: number, target: number | undefined, text: (value: number) => string): Row['of'] =>
      target ? { amount, target, shown: text(target), percent: `${Math.round((amount / target) * 100)}%` } : null;
    const calories: Row = {
      id: 'kcal',
      label: 'Calories',
      value: shownKcal(values.kcal),
      unit: 'kcal',
      of: of(values.kcal, targets?.kcal, shownKcal),
      colour: 'kcal',
      atLeast: false,
    };
    const macros = MACROS.filter(({ key }) => values[key] !== null).map(
      ({ key, label, colour }): Row => ({
        id: key,
        label,
        value: shownNutrient(values[key]!),
        unit: 'g',
        of: of(values[key]!, targets?.[key], (target) => shown(target)),
        colour,
        atLeast: false,
      }),
    );
    const known = NUTRIENTS.filter(({ name }) => this.nutrients()[name] !== undefined);
    const others = NUTRIENT_GROUPS.map((name) => ({
      name: name as string,
      rows: known
        .filter(({ group }) => group === name)
        .map(
          (nutrient): Row => ({
            id: nutrient.name,
            label: nutrient.label,
            value: shownNutrient(this.nutrients()[nutrient.name]!),
            unit: nutrient.unit,
            of: null,
            colour: 'other',
            atLeast: this.incomplete().includes(nutrient.name),
          }),
        ),
    }));
    return [{ name: 'Calories', rows: [calories] }, { name: 'Macros', rows: macros }, ...others].filter(
      ({ rows }) => rows.length,
    );
  });

  constructor() {
    addIcons({ chevronDown });
  }
}
