import { Component, computed, inject, signal } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { GoalsService } from '../../core/goals.service';
import { localDay } from '../../core/local-date';
import { IntakeDay, NutritionService } from '../../core/nutrition.service';
import { LoadStateComponent } from '../../shared/ui/load-state.component';
import { shown } from '../log/amount';
import { periodText } from '../log/days';
import { NutrientGroup, NutrientRowsComponent } from '../nutrition/nutrient-rows.component';
import { BarChartComponent, BarLine, BarSeries } from './bar-chart.component';
import { averageOf, averagedDays, barValues, barsOf, isUsable } from './bars';
import { ChartFiguresComponent } from './chart-figures.component';
import { ChartLegendComponent, LegendItem } from './chart-legend.component';
import { ChartRange, rangeStart } from './chart-range';
import { kcalText } from './estimate-text';
import { RangeSegmentComponent } from './range-segment.component';

const MACROS = [
  { key: 'proteinG', id: 'protein', name: 'Protein', kcal: 4 },
  { key: 'fatG', id: 'fat', name: 'Fat', kcal: 9 },
  { key: 'carbsG', id: 'carbs', name: 'Carbs', kcal: 4 },
] as const;

/** The calories of each macro over a range, and their averages against the targets */
@Component({
  selector: 'app-macros-chart',
  template: `
    <ion-header class="screen-header ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-back-button defaultHref="/dashboard" text="" aria-label="Back"></ion-back-button>
        </ion-buttons>
        <ion-title role="heading" aria-level="1">Macros</ion-title>
      </ion-toolbar>
    </ion-header>

    <ion-content class="screen-pushed">
      <app-load-state [error]="error()" [loading]="loading()" what="your macros" (retry)="load()" />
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
          @if (chart.averages; as averages) {
            <app-nutrient-rows [groups]="averages" />
          }
        } @else {
          <!-- (wording: draft — Ivan to confirm) -->
          <p class="empty-note text-secondary">Log your first food to see your macros.</p>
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
    NutrientRowsComponent,
  ],
})
export class MacrosPage {
  private nutrition = inject(NutritionService);
  private goals = inject(GoalsService);

  protected readonly kcalText = kcalText;
  protected readonly range = signal<ChartRange>('1W');
  private today = signal(localDay());

  protected readonly error = computed(() => this.nutrition.error() || this.goals.error());
  protected readonly loading = computed(() => !this.nutrition.intake() || !this.goals.all());

  /** Null before the first food */
  protected readonly chart = computed(() => {
    const days = this.nutrition.intake() ?? [];
    if (!days.length) return null;
    const today = this.today();
    const range = this.range();
    const targets = this.goals.on(today)?.targets ?? null;
    const usable = (day: IntakeDay) => isUsable(day, today);
    const bars = barsOf(rangeStart(range, today) ?? days[0].date, today);
    const averaged = averagedDays(range, days[0].date, today);
    const counted = days.filter((day) => usable(day) && !!averaged && day.date >= averaged.from);
    const average = averageOf(counted.map(({ kcal }) => kcal));
    const series = MACROS.map(
      ({ key, id, name, kcal }): BarSeries => ({
        name,
        colour: id,
        values: barValues(bars, days, (day) => (day[key] === null ? null : day[key]! * kcal), usable),
      }),
    );
    const grams = MACROS.map(({ key, id, name }) => ({
      id,
      name,
      average: averageOf(counted.map((day) => day[key])),
      target: targets?.[key] ?? 0,
    })).filter(({ average }) => average !== null);
    const shownAverage = average === null ? '–' : kcalText(average);
    return {
      bars,
      // The design has protein on top
      series: [...series].reverse(),
      line: targets
        ? ({ name: 'Target', kind: 'target', values: bars.bars.map(() => targets.kcal) } as BarLine)
        : null,
      figures: [
        { name: 'Average', value: shownAverage, unit: 'kcal' },
        ...(targets ? [{ name: 'Target', value: kcalText(targets.kcal), unit: 'kcal' }] : []),
      ],
      dates: averaged ? `Average of ${periodText(averaged.from, averaged.to)}` : '',
      label:
        `Calories of protein, fat and carbs by ${bars.unit}, ${periodText(bars.bars[0].from, today)}. ` +
        `Average ${shownAverage} kcal${targets ? ` against a target of ${kcalText(targets.kcal)} kcal` : ''}.`,
      legend: [
        ...MACROS.map(({ id, name }): LegendItem => ({ key: id, name })),
        ...(targets ? [{ key: 'dashed', name: 'Target' }] : []),
      ] as LegendItem[],
      averages: grams.length
        ? ([
            {
              // (wording without targets: draft — Ivan to confirm)
              name: targets ? 'Averages against targets' : 'Averages',
              rows: grams.map(({ id, name, average: value, target }) => ({
                id,
                label: name,
                value: shown(value!),
                unit: 'g',
                of: target
                  ? { amount: value!, target, shown: shown(target), percent: `${Math.round((value! / target) * 100)}%` }
                  : null,
                colour: id,
              })),
            },
          ] as NutrientGroup[])
        : null,
    };
  });

  ionViewWillEnter() {
    this.load();
  }

  protected load() {
    this.today.set(localDay());
    this.nutrition.refresh();
    this.goals.refresh();
  }
}
