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
import { dateTicks } from './chart-range';
import { weightText } from './weight-text';

export interface WeightDay {
  date: string;
  trendKg: number;
  /** Null on a day without a weigh-in */
  scaleKg: number | null;
}

/** With more weigh-ins than this their dots run into each other, and the line alone shows them (draft — Ivan to confirm) */
const MAX_DOTS = 40;
const HALF_A_DAY = 43_200_000;
const DOT_RADIUS = 3;
/** Left free above and below the weights, or a steady weight would look wild (draft — Ivan to confirm) */
const ROOM_KG = 0.5;

/** Midnight in UTC, so that every day is as long as the others */
const at = (date: string) => Date.parse(date);
const dateAt = (time: number) => new Date(time).toISOString().slice(0, 10);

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
      font-size: 13px;
      color: var(--text-2);
    }

    .key {
      display: inline-block;
      width: 18px;
      margin-inline-end: 8px;
      border-top: 1.5px solid var(--text-3);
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
    // A canvas can't use the tokens themselves, so this takes their values anew for each theme
    this.theme.dark();
    const css = getComputedStyle(document.documentElement);
    const token = (name: string) => css.getPropertyValue(name).trim();
    const [text, labelText, muted, grid, surface] = ['--text', '--text-2', '--text-3', '--line', '--surface-2'].map(token);
    const [uiFont, numberFont] = ['--font-ui', '--font-num'].map(token);

    const days = this.days();
    const [from, to] = [at(this.from()), at(this.to())];
    // A single day needs some room around it
    const room = from === to ? HALF_A_DAY : 0;
    const ticks = dateTicks(this.from(), this.to());
    const labels = new Map(ticks.map(({ date, label }) => [at(date), label]));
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
          x: {
            type: 'linear',
            min: from - room,
            max: to + room,
            grid: { display: false },
            border: { display: false },
            afterBuildTicks: (scale) => {
              scale.ticks = ticks.map(({ date }) => ({ value: at(date) }));
            },
            ticks: {
              color: labelText,
              font: { family: uiFont, size: 12 },
              maxRotation: 0,
              callback: (value) => labels.get(Number(value)) ?? '',
            },
          },
          y: {
            suggestedMin: Math.min(...weights) - ROOM_KG,
            suggestedMax: Math.max(...weights) + ROOM_KG,
            grid: { color: grid },
            border: { display: false },
            ticks: {
              color: labelText,
              font: { family: numberFont, size: 14 },
              maxTicksLimit: 5,
              precision: 1,
              callback: (value) => weightText(Number(value)),
            },
          },
        },
        plugins: {
          tooltip: {
            backgroundColor: surface,
            titleColor: text,
            bodyColor: text,
            titleFont: { family: uiFont },
            bodyFont: { family: uiFont },
            boxWidth: 8,
            boxHeight: 8,
            boxPadding: 5,
            callbacks: {
              title: (items) => (items.length ? shortDate(dateAt(items[0].parsed.x ?? 0)) : ''),
              label: ({ dataset, parsed }) => `${dataset.label} ${weightText(parsed.y ?? 0)} kg`,
            },
          },
        },
      },
    };
  });
}
