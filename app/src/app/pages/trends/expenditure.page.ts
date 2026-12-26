import { Component, computed, inject, signal } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { ExpenditureService } from '../../core/expenditure.service';
import { WeighInsService } from '../../core/weigh-ins.service';
import { LoadStateComponent } from '../../shared/ui/load-state.component';
import { shortDate } from '../log/days';
import { averageOf } from './bars';
import { ChartFiguresComponent } from './chart-figures.component';
import { ChartLegendComponent, LegendItem } from './chart-legend.component';
import { ChartRange, daysInRange } from './chart-range';
import { changesOf } from './changes';
import { DetailRowsComponent } from './detail-rows.component';
import { MISSING_LONG, STATE_MEANINGS, STATE_NAMES, kcalText, rangeText, signedKcal } from './estimate-text';
import { ExpenditureChartComponent } from './expenditure-chart.component';
import { RangeSegmentComponent } from './range-segment.component';
import { StateMarkerComponent } from './state-marker.component';

/** The estimate of daily expenditure: over a range, now, and what its state means */
@Component({
  selector: 'app-expenditure',
  templateUrl: './expenditure.page.html',
  styleUrls: ['./expenditure.page.scss'],
  standalone: true,
  imports: [
    IonicModule,
    LoadStateComponent,
    ChartFiguresComponent,
    ExpenditureChartComponent,
    RangeSegmentComponent,
    ChartLegendComponent,
    StateMarkerComponent,
    DetailRowsComponent,
  ],
})
export class ExpenditurePage {
  private service = inject(ExpenditureService);
  private weighIns = inject(WeighInsService);

  protected readonly range = signal<ChartRange>('3M');
  protected readonly legend: LegendItem[] = [
    { key: 'band', name: 'Range' },
    { key: 'confident', name: STATE_NAMES.CONFIDENT },
    { key: 'updating', name: STATE_NAMES.UPDATING },
    { key: 'on-pause', name: STATE_NAMES.ON_PAUSE },
  ];

  protected readonly error = this.service.error;
  protected readonly expenditure = this.service.expenditure;
  protected readonly loading = computed(() => !this.expenditure());
  protected readonly missing = computed(() => MISSING_LONG[this.expenditure()?.missing ?? 'WEIGH_IN']);

  /** What the chart and its figures show; null without an estimate */
  protected readonly chart = computed(() => {
    const all = this.expenditure()?.days ?? [];
    const shown = daysInRange(this.range(), all);
    if (!shown) return null;
    const { days } = shown;
    const now = days[days.length - 1];
    return {
      ...shown,
      period: `${shortDate(shown.from)} – ${shortDate(shown.to)}`,
      figures: [
        { name: 'Average', value: kcalText(averageOf(days.map(({ estimateKcal }) => estimateKcal))!), unit: 'kcal' },
        { name: 'Change', value: signedKcal(now.estimateKcal - days[0].estimateKcal), unit: 'kcal' },
      ],
      kcal: kcalText(now.estimateKcal),
      range: rangeText(now),
      state: now.state,
      stateName: STATE_NAMES[now.state],
      stateMeaning: STATE_MEANINGS[now.state],
      changes: changesOf(
        all.map(({ date, estimateKcal }) => ({ date, value: estimateKcal })),
        signedKcal,
        'kcal',
      ),
    };
  });

  ionViewWillEnter() {
    this.load();
  }

  /** The expenditure is loaded with the weigh-ins */
  protected load() {
    this.weighIns.refresh();
  }
}
