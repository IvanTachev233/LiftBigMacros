import { Component, computed, inject, signal } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { WeighInsService } from '../../core/weigh-ins.service';
import { SwipeDeleteRowComponent } from '../../shared/ui/swipe-delete-row.component';
import { fullDate, shortDate } from '../log/days';
import { ChartRange, daysInRange } from './chart-range';
import { RangeSegmentComponent } from './range-segment.component';
import { WeighInActionsService } from './weigh-in-actions.service';
import { WeightChartComponent } from './weight-chart.component';
import { changeText, weightText } from './weight-text';

// (draft — Ivan to confirm)
const FIRST_ROWS = 30;
const MORE_ROWS = 90;

/** Scale weight and trend weight over a range, and every weigh-in */
@Component({
  selector: 'app-weight',
  templateUrl: './weight.page.html',
  styleUrls: ['./weight.page.scss'],
  standalone: true,
  imports: [IonicModule, SwipeDeleteRowComponent, WeightChartComponent, RangeSegmentComponent],
})
export class WeightPage {
  private service = inject(WeighInsService);
  protected readonly actions = inject(WeighInActionsService);

  protected readonly weightText = weightText;
  protected readonly fullDate = fullDate;

  // (draft — Ivan to confirm)
  protected readonly range = signal<ChartRange>('3M');
  private rows = signal(FIRST_ROWS);

  protected readonly error = this.service.error;
  protected readonly weighIns = this.service.weighIns;
  protected readonly newestFirst = computed(() => [...(this.weighIns() ?? [])].reverse().slice(0, this.rows()));
  protected readonly hasMore = computed(() => (this.weighIns() ?? []).length > this.rows());

  /** What the chart and its figures show; null without a trend, as before the first weigh-in */
  protected readonly chart = computed(() => {
    const shown = daysInRange(this.range(), this.service.trend() ?? []);
    if (!shown) return null;
    const { from, to } = shown;
    const scaleKg = new Map(this.weighIns()?.map(({ date, weightKg }) => [date, weightKg]));
    const days = shown.days.map(({ date, trendWeightKg }) => ({
      date,
      trendKg: trendWeightKg,
      scaleKg: scaleKg.get(date) ?? null,
    }));
    const now = days[days.length - 1].trendKg;
    return {
      days,
      from,
      to,
      period: `${shortDate(from)} – ${shortDate(to)}`,
      now: weightText(now),
      change: changeText(now - days[0].trendKg),
    };
  });

  ionViewWillEnter() {
    this.load();
  }

  protected load() {
    this.service.refresh();
  }

  protected showMore() {
    this.rows.update((rows) => rows + MORE_ROWS);
  }
}
