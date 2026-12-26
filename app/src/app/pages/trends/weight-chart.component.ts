import { Component, computed, inject, input } from '@angular/core';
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
const MAX_DOTS = 40;
const DOT_RADIUS = 3;
/** Left free above and below the weights, or a steady weight would look wild (draft — Ivan to confirm) */
const ROOM_KG = 0.5;

/** Trend weight as the strong line over a thin line of scale weight, with a legend */
@Component({
  selector: 'app-weight-chart',
  template: `
    <div class="chart">
      <canvas baseChart type="line" role="img" [attr.aria-label]="label()" [data]="config().data" [options]="config().options"></canvas>
    </div>
    <ul class="legend">
      <li><span class="key trend" aria-hidden="true"></span>Trend weight</li>
      <li><span class="key scale" aria-hidden="true"></span>Scale weight</li>
    </ul>
  `,
  styles: `
    :host {
      display: block;
    }

    .chart {
      position: relative;
      height: 240px;
    }

    .legend {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 4px 20px;
      margin: 12px 0 0;
      padding: 0;
      list-style: none;
      font-size: var(--fs-caption);
      color: var(--text-2);
    }

    .key {
      display: inline-block;
      width: 18px;
      margin-inline-end: 8px;
      border-top: 1.5px solid var(--mid);
      vertical-align: middle;

      &.trend {
        border-top: 3px solid var(--text);
      }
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

  protected readonly label = computed(() => {
    const days = this.days();
    const [first, last] = [days[0], days[days.length - 1]].map(({ trendKg }) => weightText(trendKg));
    return `Scale weight and trend weight, ${shortDate(this.from())} to ${shortDate(this.to())}. Trend ${first} to ${last} kg.`;
  });

  readonly config = computed<Pick<ChartConfiguration<'line'>, 'data' | 'options'>>(() => {
    // Anew for each theme
    this.theme.dark();
    const colours = chartColours();
    const { text, muted } = colours;

    const days = this.days();
    const scale = days.map(({ scaleKg }) => scaleKg).filter((kg): kg is number => kg !== null);
    const weights = [...scale, ...days.map(({ trendKg }) => trendKg)];
    const dots = scale.length <= MAX_DOTS;

    return {
      data: {
        // The first is drawn on top. Both have every day, so that a touch finds the two of one day together
        datasets: [
          {
            label: 'Trend',
            data: days.map(({ date, trendKg }) => ({ x: at(date), y: trendKg })),
            borderColor: text,
            backgroundColor: text,
            borderWidth: 3,
            pointRadius: 0,
          },
          {
            label: 'Scale',
            data: days.map(({ date, scaleKg }) => ({ x: at(date), y: scaleKg as number })),
            borderColor: muted,
            backgroundColor: muted,
            borderWidth: 1.5,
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
