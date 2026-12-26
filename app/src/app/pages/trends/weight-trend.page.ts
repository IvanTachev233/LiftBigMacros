import { Component, computed, inject, signal } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { WeighInsService } from '../../core/weigh-ins.service';
import { LoadStateComponent } from '../../shared/ui/load-state.component';
import { shortDate } from '../log/days';
import { changesOf } from './changes';
import { ChartFiguresComponent } from './chart-figures.component';
import { ChartLegendComponent, LegendItem } from './chart-legend.component';
import { ChartRange } from './chart-range';
import { DetailRowsComponent } from './detail-rows.component';
import { RangeSegmentComponent } from './range-segment.component';
import { WeightChartComponent } from './weight-chart.component';
import { weightDays } from './weight-days';
import { changeText, weightText } from './weight-text';

/** Trend weight over scale weight, and how much it changed */
@Component({
  selector: 'app-weight-trend',
  templateUrl: './weight-trend.page.html',
  standalone: true,
  imports: [
    IonicModule,
    LoadStateComponent,
    ChartFiguresComponent,
    WeightChartComponent,
    RangeSegmentComponent,
    ChartLegendComponent,
    DetailRowsComponent,
  ],
})
export class WeightTrendPage {
  private weighIns = inject(WeighInsService);

  protected readonly range = signal<ChartRange>('3M');
  protected readonly legend: LegendItem[] = [
    { key: 'line', name: 'Trend weight' },
    { key: 'thin', name: 'Scale weight' },
  ];

  protected readonly error = this.weighIns.error;
  protected readonly loading = computed(() => !this.weighIns.trend());

  /** Null before the first weigh-in */
  protected readonly chart = computed(() => {
    const trend = this.weighIns.trend() ?? [];
    const shown = weightDays(this.range(), trend, this.weighIns.weighIns() ?? []);
    if (!shown) return null;
    const { days, from, to } = shown;
    const now = days[days.length - 1].trendKg;
    return {
      days,
      from,
      to,
      period: `${shortDate(from)} – ${shortDate(to)}`,
      figures: [
        { name: 'Trend weight', value: weightText(now), unit: 'kg' },
        { name: 'Change', value: changeText(now - days[0].trendKg), unit: 'kg' },
      ],
      changes: changesOf(
        trend.map(({ date, trendWeightKg }) => ({ date, value: trendWeightKg })),
        changeText,
        'kg',
      ),
    };
  });

  ionViewWillEnter() {
    this.load();
  }

  protected load() {
    this.weighIns.refresh();
  }
}
