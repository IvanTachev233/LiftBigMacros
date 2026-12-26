import { Component, computed, inject, signal } from '@angular/core';
import { formatDate } from '@angular/common';
import { IonicModule } from '@ionic/angular';
import { ExpenditureService } from '../../core/expenditure.service';
import { localDay } from '../../core/local-date';
import { IntakeDay, NutritionService } from '../../core/nutrition.service';
import { WeighInsService } from '../../core/weigh-ins.service';
import { LoadStateComponent } from '../../shared/ui/load-state.component';
import { addDays, periodText } from '../log/days';
import { BarChartComponent, BarLine, BarSeries } from './bar-chart.component';
import { averageOf, averagedDays, barValues, barsOf, isUsable } from './bars';
import { ChartFiguresComponent } from './chart-figures.component';
import { ChartLegendComponent, LegendItem } from './chart-legend.component';
import { ChartRange, rangeStart } from './chart-range';
import { DetailRow, DetailRowsComponent } from './detail-rows.component';
import { MISSING_LONG, kcalText, signedKcal } from './estimate-text';
import { RangeSegmentComponent } from './range-segment.component';

/** What was eaten against what was burned. (wording: draft — Ivan to confirm, but for the design's) */
@Component({
  selector: 'app-energy-balance',
  template: `
    <ion-header class="screen-header ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-back-button defaultHref="/dashboard" text="" aria-label="Back"></ion-back-button>
        </ion-buttons>
        <ion-title role="heading" aria-level="1">Energy balance</ion-title>
      </ion-toolbar>
    </ion-header>

    <ion-content class="screen-pushed">
      <app-load-state [error]="error()" [loading]="loading()" what="your energy balance" (retry)="load()" />
      @if (!loading()) {
        @if (chart(); as chart) {
          <app-chart-figures [figures]="chart.figures" [dates]="chart.dates" />
          <app-bar-chart
            [bars]="chart.bars"
            [series]="chart.series"
            [line]="chart.line"
            [label]="chart.label"
            unit="kcal"
            [text]="kcalText"
          />
          <app-range-segment [(range)]="range" />
          <app-chart-legend [items]="chart.legend" />
          <app-detail-rows heading="Last 7 days" [rows]="week()" />
        } @else {
          <p class="empty-note text-secondary">{{ missing() }}</p>
        }
      }
    </ion-content>
  `,
  standalone: true,
  imports: [
    IonicModule,
    LoadStateComponent,
    ChartFiguresComponent,
    BarChartComponent,
    RangeSegmentComponent,
    ChartLegendComponent,
    DetailRowsComponent,
  ],
})
export class EnergyBalancePage {
  private expenditureService = inject(ExpenditureService);
  private weighIns = inject(WeighInsService);
  private nutrition = inject(NutritionService);

  protected readonly kcalText = kcalText;
  protected readonly range = signal<ChartRange>('1W');
  private today = signal(localDay());

  private expenditure = this.expenditureService.expenditure;
  protected readonly error = computed(() => this.expenditureService.error() || this.nutrition.error());
  protected readonly loading = computed(() => !this.expenditure() || !this.nutrition.intake());
  protected readonly missing = computed(() => MISSING_LONG[this.expenditure()?.missing ?? 'WEIGH_IN']);

  private burned = computed(
    () => new Map((this.expenditure()?.days ?? []).map(({ date, estimateKcal }) => [date, estimateKcal])),
  );

  /** Null without an estimate, as there is nothing to compare with */
  protected readonly chart = computed(() => {
    const days = this.expenditure()?.days ?? [];
    const intake = this.nutrition.intake() ?? [];
    if (!days.length) return null;
    const today = this.today();
    const range = this.range();
    const bars = barsOf(rangeStart(range, today) ?? days[0].date, today);
    const usable = (day: IntakeDay) => isUsable(day, today);
    const eaten = barValues(bars, intake, ({ kcal }) => kcal, usable);
    const { unit } = bars;
    const name = unit === 'day' ? 'Intake' : `Intake, average by ${unit}`;
    const averaged = averagedDays(range, days[0].date, today);
    const counted = intake.filter(
      (day) => usable(day) && !!averaged && day.date >= averaged.from && this.burned().has(day.date),
    );
    // The last week's is the one of the Dashboard's card
    const balance =
      range === '1W'
        ? days[days.length - 1].energyBalanceKcal
        : averageOf(counted.map(({ date, kcal }) => kcal - this.burned().get(date)!));
    const average = averageOf(
      intake.filter((day) => usable(day) && !!averaged && day.date >= averaged.from).map(({ kcal }) => kcal),
    );
    const kcal = (value: number | null) => (value === null ? '–' : kcalText(Math.abs(value)));
    const balanceName = (balance ?? 0) > 0 ? 'Average surplus' : 'Average deficit';
    return {
      bars,
      series: [{ name: 'Eaten', colour: 'muted', values: eaten }] as BarSeries[],
      line: {
        name: 'Burned',
        kind: 'expenditure',
        values: barValues(bars, days, ({ estimateKcal }) => estimateKcal, () => true),
      } as BarLine,
      figures: [
        { name: balanceName, value: kcal(balance), unit: 'kcal' },
        { name: 'Average intake', value: kcal(average), unit: 'kcal' },
      ],
      dates: averaged ? `Averages of ${periodText(averaged.from, averaged.to)}` : '',
      label:
        `Calories eaten by ${unit} against expenditure, ${periodText(bars.bars[0].from, today)}. ` +
        `${balanceName} ${kcal(balance)} kcal, average intake ${kcal(average)} kcal.`,
      legend: [
        { key: 'bar', name },
        { key: 'dotted', name: 'Expenditure' },
      ] as LegendItem[],
    };
  });

  protected readonly week = computed(() => {
    const today = this.today();
    const byDate = new Map((this.nutrition.intake() ?? []).map((day) => [day.date, day]));
    return Array.from({ length: 7 }, (_, i): DetailRow => {
      const date = addDays(today, -i);
      const [day, burned] = [byDate.get(date), this.burned().get(date)];
      const name = i ? formatDate(`${date}T00:00`, 'EEEE d MMM', 'en-US') : 'Today so far';
      if (!day || burned === undefined) return { name, note: day ? '' : 'Nothing logged', value: '–' };
      return {
        name,
        note: `${kcalText(day.kcal)} eaten, ${kcalText(burned)} burned${day.partlyLogged ? '. Partly logged' : ''}`,
        // As the two figures beside it are shown
        value: signedKcal(Math.round(day.kcal) - Math.round(burned)),
        unit: 'kcal',
      };
    });
  });

  ionViewWillEnter() {
    this.load();
  }

  /** The expenditure is loaded with the weigh-ins */
  protected load() {
    this.today.set(localDay());
    this.weighIns.refresh();
    this.nutrition.refresh();
  }
}
