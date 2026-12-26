import { Component, computed, inject, signal } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { ExpenditureService } from '../../core/expenditure.service';
import { WeighInsService } from '../../core/weigh-ins.service';
import { shortDate } from '../log/days';
import { ChartRange, daysInRange } from './chart-range';
import { MISSING_LONG, STATE_MEANINGS, STATE_NAMES, kcalText, rangeText } from './estimate-text';
import { ExpenditureChartComponent } from './expenditure-chart.component';
import { RangeSegmentComponent } from './range-segment.component';
import { StateMarkerComponent } from './state-marker.component';

/** The estimate of daily expenditure: now, what its state means, and over a range */
@Component({
  selector: 'app-expenditure',
  templateUrl: './expenditure.page.html',
  styleUrls: ['./expenditure.page.scss'],
  standalone: true,
  imports: [IonicModule, ExpenditureChartComponent, RangeSegmentComponent, StateMarkerComponent],
})
export class ExpenditurePage {
  private service = inject(ExpenditureService);
  private weighIns = inject(WeighInsService);

  // (draft — Ivan to confirm)
  protected readonly range = signal<ChartRange>('3M');

  protected readonly error = this.service.error;
  protected readonly expenditure = this.service.expenditure;
  protected readonly missing = computed(() => MISSING_LONG[this.expenditure()?.missing ?? 'WEIGH_IN']);

  /** What the chart and its figures show; null without an estimate */
  protected readonly chart = computed(() => {
    const shown = daysInRange(this.range(), this.expenditure()?.days ?? []);
    if (!shown) return null;
    const now = shown.days[shown.days.length - 1];
    return {
      ...shown,
      period: `${shortDate(shown.from)} – ${shortDate(shown.to)}`,
      kcal: kcalText(now.estimateKcal),
      range: rangeText(now),
      state: now.state,
      stateName: STATE_NAMES[now.state],
      stateMeaning: STATE_MEANINGS[now.state],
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
