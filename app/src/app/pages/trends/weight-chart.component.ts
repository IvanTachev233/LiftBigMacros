import { Component, booleanAttribute, computed, inject, input } from '@angular/core';
import {
  ChartConfiguration,
  LineController,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
} from 'chart.js';
import { BaseChartDirective, provideCharts } from 'ng2-charts';
import { ThemeService } from '../../core/theme.service';
import { shortDate } from '../log/days';
import { at, chartColours, dateScale, dayTooltip, valueScale } from './date-chart';
import { weightText } from './weight-text';

export interface WeightDay {
  date: string;
  trendKg: number;
  /** Null on a day without a weigh-in */
  scaleKg: number | null;
}

/** With more weigh-ins than this their dots run into each other, and the line alone shows them (draft — Ivan to confirm) */
export const MAX_DOTS = 40;
const DOT_RADIUS = 3.5;
/** Left free above and below the weights, or a steady weight would look wild (draft — Ivan to confirm) */
const ROOM_KG = 0.5;

const scaleOf = (days: readonly WeightDay[]) =>
  days.map(({ scaleKg }) => scaleKg).filter((kg): kg is number => kg !== null);

/** Trend weight as the strong line over a thin line of scale weight, or scale weight alone with a dot for each weigh-in */
@Component({
  selector: 'app-weight-chart',
  template: `
    <div class="chart">
      <canvas baseChart type="line" role="img" [attr.aria-label]="label()" [data]="config().data" [options]="config().options"></canvas>
    </div>
  `,
  styles: `
    .chart {
      position: relative;
      height: 202px;
    }
  `,
  standalone: true,
  imports: [BaseChartDirective],
  providers: [provideCharts({ registerables: [LineController, LineElement, PointElement, LinearScale, Tooltip] })],
})
export class WeightChartComponent {
  private theme = inject(ThemeService);

  /** The days in the range that have a trend, in date order */
  readonly days = input.required<WeightDay[]>();
  readonly from = input.required<string>();
  readonly to = input.required<string>();
  readonly scaleOnly = input(false, { transform: booleanAttribute });

  protected readonly label = computed(() => {
    const days = this.days();
    if (this.scaleOnly()) {
      const kg = scaleOf(days);
      const ends = kg.length ? ` From ${weightText(kg[0])} to ${weightText(kg[kg.length - 1])} kg.` : '';
      return `Scale weight, ${shortDate(this.from())} to ${shortDate(this.to())}.${ends}`;
    }
    const [first, last] = [days[0], days[days.length - 1]].map(({ trendKg }) => weightText(trendKg));
    return `Scale weight and trend weight, ${shortDate(this.from())} to ${shortDate(this.to())}. Trend ${first} to ${last} kg.`;
  });

  readonly config = computed<Pick<ChartConfiguration<'line'>, 'data' | 'options'>>(() => {
    // Anew for each theme
    this.theme.dark();
    const colours = chartColours();
    const { text, muted } = colours;

    const days = this.days();
    const alone = this.scaleOnly();
    const scale = scaleOf(days);
    const weights = alone ? scale : [...scale, ...days.map(({ trendKg }) => trendKg)];
    // The trend's own page has them on a page of their own
    const dots = alone && scale.length <= MAX_DOTS;

    return {
      data: {
        // The first is drawn on top. Both have every day, so that a touch finds the two of one day together
        datasets: [
          ...(alone
            ? []
            : [
                {
                  label: 'Trend',
                  data: days.map(({ date, trendKg }) => ({ x: at(date), y: trendKg })),
                  borderColor: text,
                  backgroundColor: text,
                  borderWidth: 3.25,
                  pointRadius: 0,
                },
              ]),
          {
            label: 'Scale',
            data: days.map(({ date, scaleKg }) => ({ x: at(date), y: scaleKg as number })),
            borderColor: muted,
            backgroundColor: alone ? text : muted,
            pointBorderWidth: 0,
            borderWidth: alone ? 2 : 1.5,
            pointRadius: dots ? DOT_RADIUS : 0,
            // Whole at the edges too, where today's is
            clip: DOT_RADIUS + 1,
            spanGaps: true,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        interaction: { mode: 'index', intersect: false },
        scales: {
          x: dateScale(this.from(), this.to(), colours),
          y: valueScale(Math.min(...weights) - ROOM_KG, Math.max(...weights) + ROOM_KG, colours, {
            precision: 1,
            callback: (value) => weightText(Number(value)),
          }),
        },
        plugins: {
          tooltip: dayTooltip(colours, ({ dataset, parsed }) => `${dataset.label} ${weightText(parsed.y ?? 0)} kg`),
        },
      },
    };
  });
}
