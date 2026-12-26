import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { MAINTAIN_KG } from '../../core/goal-rules';
import { GoalsService, SetGoal } from '../../core/goals.service';
import { localDay } from '../../core/local-date';
import { roundTo } from '../../core/nutrition';
import { WeighInsService } from '../../core/weigh-ins.service';
import { LoadStateComponent } from '../../shared/ui/load-state.component';
import { longDate, shortDate } from '../log/days';
import { GoalChartComponent } from '../plan/goal-chart.component';
import { Progress, endDate, plannedKg, progressOf } from '../plan/goal-progress';
import { ChartFiguresComponent } from './chart-figures.component';
import { ChartLegendComponent, LegendItem } from './chart-legend.component';
import { ChartRange, rangeStart } from './chart-range';
import { DetailRow, DetailRowsComponent } from './detail-rows.component';
import { RangeSegmentComponent } from './range-segment.component';
import { changeText, weightText } from './weight-text';

/** Trend weight against the goal's planned line. (wording: draft — Ivan to confirm, but for the design's) */
@Component({
  selector: 'app-goal-progress',
  template: `
    <ion-header class="screen-header ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-back-button defaultHref="/dashboard" text="" aria-label="Back"></ion-back-button>
        </ion-buttons>
        <ion-title role="heading" aria-level="1">Goal progress</ion-title>
      </ion-toolbar>
    </ion-header>

    <ion-content class="screen-pushed">
      <app-load-state [error]="error()" [loading]="loading()" what="your goal" (retry)="load()" />
      @if (!loading()) {
        @if (view(); as view) {
          <app-chart-figures [figures]="view.figures" [dates]="view.dates" />
          <app-goal-chart [days]="view.days" [target]="view.target" />
          <app-range-segment [(range)]="range" />
          <app-chart-legend [items]="view.legend" />
          <app-detail-rows heading="Your goal" [rows]="view.rows" />
        } @else {
          <p class="empty-note text-secondary">
            {{ hasGoal() ? 'Your progress starts with your first weigh-in.' : 'Set a goal to see your progress.' }}
          </p>
          @if (!hasGoal()) {
            <ion-button class="btn-primary set-goal" expand="block" routerLink="/plan/new-goal">Set a goal</ion-button>
          }
        }
      }
    </ion-content>
  `,
  standalone: true,
  imports: [
    IonicModule,
    RouterLink,
    LoadStateComponent,
    ChartFiguresComponent,
    GoalChartComponent,
    RangeSegmentComponent,
    ChartLegendComponent,
    DetailRowsComponent,
  ],
})
export class GoalProgressPage {
  private goals = inject(GoalsService);
  private weighIns = inject(WeighInsService);

  protected readonly range = signal<ChartRange>('All');
  private today = signal(localDay());

  protected readonly error = computed(() => this.goals.error() || this.weighIns.error());
  protected readonly loading = computed(() => !this.goals.all() || !this.weighIns.trend());
  protected readonly hasGoal = computed(() => !!this.goals.all()?.length);

  /** Null without a goal or a trend weight */
  protected readonly view = computed(() => {
    const [goal] = this.goals.all() ?? [];
    const trend = this.weighIns.trend() ?? [];
    const today = this.today();
    const progress = goal && progressOf(goal, trend, today);
    if (!goal || !progress) return null;
    const start = rangeStart(this.range(), today);
    const from = start && start > goal.since ? start : goal.since;
    const inRange = trend.filter(({ date }) => date >= from);
    // One that starts tomorrow, or a weigh-in only from before it, still has its last trend weight
    const days = (inRange.length ? inRange : trend.slice(-1)).map(({ date, trendWeightKg }) => ({
      date,
      trendKg: trendWeightKg,
      plannedKg: plannedKg(goal, progress, date),
    }));
    // The planned line goes on to its end where the whole goal is shown
    const planned = goal.kind === 'MAINTAIN' ? null : plannedEnd(goal, progress);
    const target = from === goal.since && planned && planned > today ? { date: planned, kg: progress.targetKg } : null;
    return {
      days,
      target,
      figures: [
        progress.percentDone === null
          ? { name: 'Against target', value: changeText(progress.endKg - progress.targetKg), unit: 'kg' }
          : { name: 'Done', value: String(progress.percentDone), unit: '%' },
        { name: 'Trend weight', value: weightText(progress.endKg), unit: 'kg' },
      ],
      dates: `${shortDate(days[0].date)} – ${shortDate(target?.date ?? today)}`,
      legend: [
        { key: 'line', name: 'Trend weight' },
        { key: 'dashed', name: 'Planned' },
        ...(target ? [{ key: 'target', name: 'Target' }] : []),
      ] as LegendItem[],
      rows: rowsOf(goal, progress, today),
    };
  });

  ionViewWillEnter() {
    this.load();
  }

  protected load() {
    this.today.set(localDay());
    this.goals.refresh();
    this.weighIns.refresh();
  }
}

/** The day the plan reaches the target */
const plannedEnd = (goal: SetGoal, { startKg, targetKg }: Progress) =>
  endDate(goal.since, Math.abs(targetKg - startKg), goal.speedKgPerWeek!);

function rowsOf(goal: SetGoal, progress: Progress, today: string): DetailRow[] {
  const { startKg, endKg, targetKg, leftKg } = progress;
  const kg = (value: number) => ({ value: weightText(value), unit: 'kg' });
  const both: DetailRow[] = [
    { name: 'Start weight', note: longDate(goal.since), ...kg(startKg) },
    { name: 'Target weight', ...kg(targetKg) },
  ];
  if (goal.kind === 'MAINTAIN') {
    const range = [targetKg - MAINTAIN_KG, targetKg + MAINTAIN_KG].map(weightText).join('–');
    return [...both, { name: 'Range to stay in', value: range, unit: 'kg' }];
  }
  const planned = plannedKg(goal, progress, today);
  // Above 0 when there is more left than planned; between the two as they are shown
  const behind = (goal.kind === 'LOSE' ? 1 : -1) * (roundTo(endKg, 1) - roundTo(planned, 1));
  const against = Math.abs(behind) < 0.05 ? 'Against plan' : behind > 0 ? 'Behind plan' : 'Ahead of plan';
  return [
    ...both,
    { name: 'Still to go', ...kg(leftKg) },
    { name: 'Planned for today', ...kg(planned) },
    { name: against, ...kg(Math.abs(behind)) },
    { name: 'Estimated end', value: leftKg ? shortDate(endDate(today, leftKg, goal.speedKgPerWeek!)) : 'Reached' },
  ];
}
