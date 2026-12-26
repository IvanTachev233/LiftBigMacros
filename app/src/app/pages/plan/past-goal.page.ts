import { Component, computed, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { GoalsService, SetGoal } from '../../core/goals.service';
import { localDay } from '../../core/local-date';
import { WeighInsService } from '../../core/weigh-ins.service';
import { shortDate } from '../log/days';
import { ChartLegendComponent, LegendItem } from '../trends/chart-legend.component';
import { changeText, weightText } from '../trends/weight-text';
import { GoalChartComponent } from './goal-chart.component';
import { Progress, lengthOf, plannedKg, progressOf } from './goal-progress';
import { GOAL_NAMES, plainNumber } from './goal-text';
import { resultOf } from './plan.page';

/** How a past goal went: the change, the trend against the plan, and the figures */
@Component({
  selector: 'app-past-goal',
  templateUrl: './past-goal.page.html',
  styleUrls: ['./past-goal.page.scss'],
  standalone: true,
  imports: [IonicModule, GoalChartComponent, ChartLegendComponent],
})
export class PastGoalPage {
  private goals = inject(GoalsService);
  private weighIns = inject(WeighInsService);
  private since = inject(ActivatedRoute).snapshot.paramMap.get('since');

  protected readonly legend: LegendItem[] = [
    { key: 'line', name: 'Trend weight' },
    { key: 'dashed', name: 'Planned' },
  ];
  protected readonly error = computed(() => this.goals.error() || this.weighIns.error());

  /** Undefined until it is loaded; null when there is no such goal, or no weight to show for it */
  protected readonly view = computed(() => {
    const goals = this.goals.all();
    const trend = this.weighIns.trend();
    if (!goals || !trend) return undefined;
    const goal = goals.find(({ since }) => since === this.since);
    const progress = goal && progressOf(goal, trend, localDay());
    if (!goal || !progress) return null;
    const endsOn = goal.endsOn ?? localDay();
    return {
      name: GOAL_NAMES[goal.kind],
      change: changeText(progress.endKg - progress.startKg),
      percent: progress.percentDone,
      result: resultOf(progress),
      period: `${shortDate(goal.since)} – ${shortDate(endsOn)}`,
      days: trend
        .filter(({ date }) => date >= goal.since && date <= endsOn)
        .map(({ date, trendWeightKg }) => ({
          date,
          trendKg: trendWeightKg,
          plannedKg: plannedKg(goal, progress, date),
        })),
      rows: rowsOf(goal, progress),
    };
  });

  ionViewWillEnter() {
    this.load();
  }

  protected load() {
    this.goals.refresh();
    this.weighIns.refresh();
  }
}

function rowsOf(goal: SetGoal, { startKg, endKg, targetKg, days, kgPerWeek }: Progress) {
  const length = lengthOf(days);
  return [
    { name: 'Start weight', value: weightText(startKg), unit: 'kg' },
    { name: 'Target weight', value: weightText(targetKg), unit: 'kg' },
    { name: 'End weight', value: weightText(endKg), unit: 'kg' },
    { name: 'Length', value: String(length.count), unit: length.unit },
    // Against the goal's direction it is below 0. Weight that was to stay has a direction too
    ...(goal.kind === 'MAINTAIN'
      ? []
      : [
          {
            name: 'Average speed',
            value: plainNumber(goal.kind === 'GAIN' ? kgPerWeek : -kgPerWeek, 2).replace('-', '−'),
            unit: 'kg a week',
          },
        ]),
  ];
}
