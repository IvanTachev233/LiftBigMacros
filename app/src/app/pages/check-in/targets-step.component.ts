import { Component, computed, input } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { CheckIn, Suggestion } from '../../core/check-ins.service';
import { MAINTAIN_KCAL, MAINTAIN_KG } from '../../core/goal-rules';
import { DayGoal, SetGoal } from '../../core/goals.service';
import { TrendDay } from '../../core/weigh-ins.service';
import { flag } from '../../shared/ui/icons';
import { NoticeBoxComponent } from '../../shared/ui/notice-box.component';
import { trendOn } from '../plan/goal-progress';
import { kcalText } from '../trends/estimate-text';
import { weightText } from '../trends/weight-text';
import { month, noSuggestionText, suggestionNote } from './check-in-text';

const MACROS = [
  { id: 'protein', name: 'Protein', value: 'proteinG' },
  { id: 'fat', name: 'Fat', value: 'fatG' },
  { id: 'carbs', name: 'Carbs', value: 'carbsG' },
] as const;

/** Calories as the goal has them: a range when maintaining */
const kcalFor = (kind: string, kcal: number) =>
  kind === 'MAINTAIN' ? `${kcalText(kcal - MAINTAIN_KCAL)}–${kcalText(kcal + MAINTAIN_KCAL)}` : kcalText(kcal);

/** Whether a suggestion comes to the goal and the targets there are */
export const changesNothing = ({ kind, targets }: Suggestion, { goal, targets: now }: DayGoal) =>
  kind === goal?.kind &&
  targets.kcal === now?.kcal &&
  MACROS.every(({ value }) => targets[value] === now[value]);

/** The last step: the new targets beside the old ones, or why there are none */
@Component({
  selector: 'app-targets-step',
  template: `
    @if (suggested(); as suggested) {
      @if (suggested.reached; as reached) {
        <ion-icon class="flag" name="flag" aria-hidden="true"></ion-icon>
        <h2 class="title-card reached">You reached {{ reached.targetKg }} kg</h2>
        <p class="lead">
          Your trend weight is at your target{{ reached.change }}. Next, you can hold it between {{ reached.lowest }} and
          {{ reached.highest }} kg.
        </p>
      } @else {
        <h2 class="title-card">{{ suggested.unchanged ? 'Your targets still fit' : 'New targets' }}</h2>
        <p class="lead">{{ suggested.note }}</p>
      }
      <div class="surface-card">
        <table>
          <thead>
            <tr>
              <th scope="col">A day</th>&ngsp;
              <th scope="col">Now</th>&ngsp;
              <th scope="col" class="new">{{ suggested.reached ? 'Maintain' : 'New' }}</th>
            </tr>
          </thead>
          <tbody>
            @for (row of suggested.rows; track row.name) {
              <tr>
                <th scope="row">
                  @if (row.id) {
                    <span class="swatch" [class]="row.id" aria-hidden="true"></span>
                  }
                  {{ row.name }}
                </th>&ngsp;
                <td class="num now">{{ row.now }}</td>&ngsp;
                <td class="num">{{ row.next }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
      @if (suggested.warnings.length) {
        <app-notice-box [lines]="suggested.warnings" />
      }
    } @else {
      <h2 class="title-card">{{ none().title }}</h2>
      <p class="lead">{{ none().lines.join(' ') }}</p>
      @if (dayGoal()?.targets; as targets) {
        <div class="surface-card current">
          <h3>Daily targets</h3>
          <p class="with-unit"><span class="num kcal">{{ kcalOf(targets.kcal) }}</span> kcal</p>
          <p class="macros">
            @for (macro of macros; track macro.id) {
              <span class="with-unit">
                <span class="swatch" [class]="macro.id" aria-hidden="true"></span>
                {{ macro.name }} <span class="num">{{ kcalText(targets[macro.value]) }}</span> g
              </span>
            }
          </p>
        </div>
      }
    }
  `,
  styles: `
    .flag {
      display: block;
      margin-top: 26px;
      font-size: 40px;
    }

    .surface-card {
      margin-top: 16px;
      padding: 14px 16px 4px;
    }

    table {
      width: 100%;
      border-collapse: collapse;
    }

    th,
    td {
      padding: 13px 0;
      font-size: var(--fs-body);
      font-weight: 500;
      line-height: calc(24 / 15);
      text-align: start;

      + * {
        text-align: end;
      }
    }

    thead th {
      padding: 0 0 8px;
      font-size: var(--fs-caption);
      font-weight: 400;
      line-height: calc(18 / 13);
      color: var(--text-2);

      &.new {
        font-weight: 600;
        color: var(--text);
      }
    }

    tbody tr + tr {
      border-top: 1px solid var(--line);
    }

    td {
      padding-inline-start: 10px;
      font-size: calc(20 * var(--px));
      font-weight: 600;
      white-space: nowrap;

      &.now {
        font-size: var(--fs-num-row);
        color: var(--text-2);
      }
    }

    .swatch {
      margin-inline-end: 4px;
    }

    .current {
      padding-bottom: 14px;

      h3 {
        margin: 0;
        font-size: var(--fs-caption);
        font-weight: 400;
        color: var(--text-2);
      }

      p {
        margin: 2px 0 0;
      }

      .kcal {
        font-size: var(--fs-num-medium);
        line-height: calc(38 / 28);
      }

      .macros {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        gap: 4px 12px;
        margin-top: 8px;

        .num {
          font-size: var(--fs-num-inline);
        }
      }
    }
  `,
  standalone: true,
  imports: [IonicModule, NoticeBoxComponent],
})
export class TargetsStepComponent {
  readonly checkIn = input.required<CheckIn>();
  /** What holds today */
  readonly dayGoal = input.required<DayGoal | undefined>();
  /** The goal since the day it was set */
  readonly goal = input.required<SetGoal | null>();
  readonly trend = input.required<readonly TrendDay[]>();
  /** How much more is burned than a week ago; null when it can't be said */
  readonly burnedMoreKcal = input.required<number | null>();

  protected readonly macros = MACROS;
  protected readonly kcalText = kcalText;
  protected readonly kcalOf = (kcal: number) => kcalFor(this.dayGoal()?.goal?.kind ?? '', kcal);
  protected readonly none = computed(() => noSuggestionText(this.checkIn()));

  protected readonly suggested = computed(() => {
    const { suggestion } = this.checkIn();
    const { goal, targets } = this.dayGoal() ?? {};
    if (!suggestion || !goal || !targets) return null;
    const next = suggestion.targets;
    const macroRows = MACROS.map(({ id, name, value }) => ({
      id,
      name: `${name}, g`,
      now: kcalText(targets[value]),
      next: kcalText(next[value]),
    }));
    return {
      unchanged: changesNothing(suggestion, { goal, targets }),
      reached: suggestion.kind === goal.kind ? null : this.reached(goal.targetWeightKg),
      note: suggestionNote(
        { kcal: next.kcal - targets.kcal, macros: macroRows.some((row) => row.now !== row.next) },
        goal,
        this.burnedMoreKcal(),
      ),
      rows: [
        { id: '', name: 'Calories', now: this.kcalOf(targets.kcal), next: kcalFor(suggestion.kind, next.kcal) },
        ...macroRows,
      ],
      warnings: suggestion.warnings.map(({ message }) => `${message}.`),
    };
  });

  constructor() {
    addIcons({ flag });
  }

  private reached(targetWeightKg: number | null) {
    const [trend, goal] = [this.trend(), this.goal()];
    const targetKg = targetWeightKg ?? 0;
    const kg = trend.length && goal ? trend[trend.length - 1].trendWeightKg - trendOn(trend, goal.since) : 0;
    const text = weightText(Math.abs(kg));
    return {
      targetKg: weightText(targetKg),
      change: text === '0.0' ? '' : `, ${kg < 0 ? 'down' : 'up'} ${text} kg since ${month(goal!.since)}`,
      lowest: weightText(targetKg - MAINTAIN_KG),
      highest: weightText(targetKg + MAINTAIN_KG),
    };
  }
}
