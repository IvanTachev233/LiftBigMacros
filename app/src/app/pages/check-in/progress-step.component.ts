import { Component, computed, input } from '@angular/core';
import { CheckIn } from '../../core/check-ins.service';
import { TargetBarComponent } from '../../shared/ui/target-bar.component';
import { STATE_MEANINGS, STATE_NAMES, kcalText } from '../trends/estimate-text';
import { changeText } from '../trends/weight-text';
import { burnNote, intakeNote, trendNote, weekday } from './check-in-text';

/** The longer of the two bars, in percent */
const LONGEST = 80;

/** The second step: the week against the goal, and what is burned now */
@Component({
  selector: 'app-progress-step',
  template: `
    <h2 class="title-card">Progress</h2>
    <section class="surface-card trend">
      <h3>Trend weight</h3>
      <p class="figure"><span class="num">{{ change() }}</span> kg {{ since() }}</p>
      @if (bars(); as bars) {
        <div class="bars" aria-hidden="true">
          <span>Actual</span><span class="bar"><span class="actual" [style.width.%]="bars.actual"></span></span>
          <span>Planned</span><span class="bar"><span class="planned" [style.width.%]="bars.planned"></span></span>
        </div>
      }
      <p class="note">{{ trend() }}</p>
    </section>

    <section class="surface-card intake">
      <h3>Average intake</h3>
      <p class="figure">
        <span><span class="num">{{ progress().averageIntakeKcal === null ? '–' : kcal(progress().averageIntakeKcal!) }}</span> kcal</span>
        @if (progress().averageTargetKcal !== null) {
          &ngsp;<span class="of">of {{ kcal(progress().averageTargetKcal!) }}</span>
        }
      </p>
      @if (progress().averageIntakeKcal !== null && progress().averageTargetKcal !== null) {
        <app-target-bar [value]="progress().averageIntakeKcal!" [target]="progress().averageTargetKcal!" />
      }
      <p class="note">{{ intake() }}</p>
    </section>

    <section class="surface-card expenditure">
      <h3>Expenditure now</h3>
      @if (progress().expenditure; as now) {
        <p class="figure">
          <span><span class="num">{{ kcal(now.estimateKcal) }}</span> kcal</span>&ngsp;
          @if (now.state !== 'CONFIDENT') {
            <span class="state">{{ stateNames[now.state] }}</span>
          }
        </p>
        @if (now.state !== 'ON_PAUSE') {
          <p class="note">{{ burn() }}</p>
        }
        @if (now.state !== 'CONFIDENT') {
          <p class="note meaning">{{ stateMeanings[now.state] }}</p>
        }
      } @else {
        <p class="figure"><span class="num">–</span> kcal</p>
        <p class="note">The estimate needs a weigh-in.</p>
      }
    </section>
  `,
  styles: `
    section {
      margin-top: 10px;
      padding: 14px 16px;
    }

    h3 {
      margin: 0;
      font-size: var(--fs-body);
      font-weight: 600;
      line-height: calc(20 / 15);
    }

    .figure {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 0 4px;
      margin: 4px 0 0;
      font-size: var(--fs-note);
      color: var(--text-2);

      span {
        color: inherit;
      }

      .num {
        font-size: var(--fs-num-medium);
        font-weight: 600;
        line-height: calc(38 / 28);
        color: var(--text);
      }

      .of,
      .state {
        margin-inline-start: auto;
      }
    }

    .bars {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      align-items: center;
      gap: 7px 14px;
      margin-top: 7px;
      font-size: var(--fs-caption);
      line-height: calc(16 / 13);

      > span {
        color: var(--text-2);
      }
    }

    .bar {
      height: 8px;
      overflow: hidden;
      border-radius: 4px;
      background: var(--track);

      span {
        display: block;
        height: 100%;
        border-radius: inherit;
      }

      .actual {
        background: var(--text);
      }

      .planned {
        background: var(--mid);
      }
    }

    app-target-bar {
      --bar-height: 8px;
      margin-top: 8px;
    }

    .note {
      margin: 10px 0 0;
      font-size: var(--fs-caption);
      line-height: calc(18 / 13);
      color: var(--text-2);

      &:empty {
        display: none;
      }

      + .meaning {
        margin-top: 4px;
      }
    }
  `,
  standalone: true,
  imports: [TargetBarComponent],
})
export class ProgressStepComponent {
  readonly checkIn = input.required<CheckIn>();
  /** The estimate of a week ago; null without one */
  readonly weekAgoKcal = input.required<number | null>();

  protected readonly kcal = kcalText;
  protected readonly stateNames = STATE_NAMES;
  protected readonly stateMeanings = STATE_MEANINGS;

  protected readonly progress = computed(() => this.checkIn().progress);
  protected readonly change = computed(() => {
    const { trendChangeKg } = this.progress();
    return trendChangeKg === null ? '–' : changeText(trendChangeKg);
  });
  protected readonly since = computed(() => {
    const { from } = this.progress();
    return from > this.checkIn().weekStartsOn ? `since ${weekday(from)}` : 'this week';
  });
  /** Both in the direction of the plan, where a change the other way is none. Null when no change was planned */
  protected readonly bars = computed(() => {
    const { trendChangeKg, plannedChangeKg } = this.progress();
    const planned = Math.abs(plannedChangeKg);
    if (trendChangeKg === null || planned < 0.005) return null;
    const actual = Math.max(0, trendChangeKg * Math.sign(plannedChangeKg));
    const share = (kg: number) => (LONGEST * kg) / Math.max(actual, planned);
    return { actual: share(actual), planned: share(planned) };
  });
  protected readonly trend = computed(() => trendNote(this.progress().trendChangeKg, this.progress().plannedChangeKg));
  protected readonly intake = computed(() => {
    const { from, averageIntakeKcal, averageTargetKcal } = this.progress();
    const days = this.checkIn().days.filter(({ date, state }) => state === 'LOGGED' && date >= from).length;
    return intakeNote(averageIntakeKcal, averageTargetKcal, days);
  });
  protected readonly burn = computed(() => burnNote(this.progress().expenditure!.estimateKcal, this.weekAgoKcal()));
}
