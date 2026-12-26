import { Component, computed, inject, signal } from '@angular/core';
import { formatDate } from '@angular/common';
import { IonicModule } from '@ionic/angular';
import { WeighIn, WeighInsService } from '../../core/weigh-ins.service';
import { LoadStateComponent } from '../../shared/ui/load-state.component';
import { SwipeDeleteRowComponent } from '../../shared/ui/swipe-delete-row.component';
import { fullDate, shortDate } from '../log/days';
import { averageOf } from './bars';
import { ChartFiguresComponent } from './chart-figures.component';
import { ChartLegendComponent, LegendItem } from './chart-legend.component';
import { ChartRange } from './chart-range';
import { RangeSegmentComponent } from './range-segment.component';
import { WeighInActionsService } from './weigh-in-actions.service';
import { MAX_DOTS, WeightChartComponent } from './weight-chart.component';
import { weightDays } from './weight-days';
import { changeText, weightText } from './weight-text';

const FIRST_MONTHS = 2;
// (draft — Ivan to confirm)
const MORE_MONTHS = 3;

interface Month {
  /** "December 2026" */
  name: string;
  rows: { weighIn: WeighIn; day: string }[];
}

/** Scale weight over a range, and every weigh-in by month to change or delete */
@Component({
  selector: 'app-scale-weight',
  templateUrl: './scale-weight.page.html',
  styleUrls: ['./scale-weight.page.scss'],
  standalone: true,
  imports: [
    IonicModule,
    LoadStateComponent,
    ChartFiguresComponent,
    WeightChartComponent,
    RangeSegmentComponent,
    ChartLegendComponent,
    SwipeDeleteRowComponent,
  ],
})
export class ScaleWeightPage {
  private service = inject(WeighInsService);
  protected readonly actions = inject(WeighInActionsService);

  protected readonly weightText = weightText;
  protected readonly fullDate = fullDate;

  protected readonly range = signal<ChartRange>('3M');

  protected readonly error = this.service.error;
  protected readonly weighIns = this.service.weighIns;
  protected readonly loading = computed(() => !this.weighIns());

  /** Null before the first weigh-in */
  protected readonly chart = computed(() => {
    const shown = weightDays(this.range(), this.service.trend() ?? [], this.weighIns() ?? []);
    if (!shown) return null;
    const { days, from, to } = shown;
    const scale = days.map(({ scaleKg }) => scaleKg).filter((kg): kg is number => kg !== null);
    const average = averageOf(scale);
    return {
      days,
      from,
      to,
      legend: [{ key: scale.length > MAX_DOTS ? 'thin' : 'dots', name: 'Scale weight' }] as LegendItem[],
      period: `${shortDate(from)} – ${shortDate(to)}`,
      // A range can have none
      figures: [
        { name: 'Average', value: average === null ? '–' : weightText(average), unit: 'kg' },
        { name: 'Change', value: scale.length ? changeText(scale[scale.length - 1] - scale[0]) : '–', unit: 'kg' },
      ],
    };
  });

  private months = computed(() => {
    const months: Month[] = [];
    for (const weighIn of [...(this.weighIns() ?? [])].reverse()) {
      const date = `${weighIn.date}T00:00`;
      const name = formatDate(date, 'MMMM y', 'en-US');
      const row = { weighIn, day: formatDate(date, 'EEEE d MMMM', 'en-US') };
      const last = months[months.length - 1];
      if (last?.name === name) last.rows.push(row);
      else months.push({ name, rows: [row] });
    }
    return months;
  });
  private shown = signal(FIRST_MONTHS);
  protected readonly shownMonths = computed(() => this.months().slice(0, this.shown()));
  protected readonly hasEarlier = computed(() => this.months().length > this.shown());

  ionViewWillEnter() {
    this.load();
  }

  protected load() {
    this.service.refresh();
  }

  protected showEarlier() {
    this.shown.update((months) => months + MORE_MONTHS);
  }
}
