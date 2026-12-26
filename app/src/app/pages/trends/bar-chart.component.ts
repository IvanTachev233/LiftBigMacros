import { Component, computed, inject, input } from '@angular/core';
import {
  BarController,
  BarElement,
  CategoryScale,
  ChartConfiguration,
  LineController,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
  TooltipItem,
} from 'chart.js';
import { BaseChartDirective, provideCharts } from 'ng2-charts';
import { ThemeService } from '../../core/theme.service';
import { periodText, shortDate } from '../log/days';
import { Bars } from './bars';
import { chartColours, dayTooltip, valueScale } from './date-chart';

export interface BarSeries {
  name: string;
  colour: 'muted' | 'protein' | 'fat' | 'carbs';
  /** One for each bar; null where there is nothing to show, which is not 0 */
  values: (number | null)[];
}

/** A line over the bars: what was burned, or a target */
export interface BarLine {
  name: string;
  kind: 'expenditure' | 'target';
  values: (number | null)[];
}

const MAX_BAR = 28;

/** Bars by day, week or month, on top of each other when there are more series, with a line over them. A touch shows the figures of one */
@Component({
  selector: 'app-bar-chart',
  template: `
    <div class="chart">
      <canvas baseChart type="bar" role="img" [attr.aria-label]="label()" [data]="config().data" [options]="config().options"></canvas>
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
  providers: [
    provideCharts({
      registerables: [
        BarController,
        BarElement,
        CategoryScale,
        LineController,
        LineElement,
        LinearScale,
        PointElement,
        Tooltip,
      ],
    }),
  ],
})
export class BarChartComponent {
  private theme = inject(ThemeService);

  readonly bars = input.required<Bars>();
  /** From the bottom up */
  readonly series = input.required<BarSeries[]>();
  readonly line = input<BarLine | null>(null);
  /** What it shows, in words */
  readonly label = input.required<string>();
  readonly unit = input.required<string>();
  /** A value as it is written */
  readonly text = input.required<(value: number) => string>();

  readonly config = computed<Pick<ChartConfiguration<'bar' | 'line', (number | null)[], string>, 'data' | 'options'>>(
    () => {
      // Anew for each theme
      this.theme.dark();
      const colours = chartColours();
      const { bars, unit: length } = this.bars();
      const line = this.line();
      const [text, unit] = [this.text(), this.unit()];
      const target = line?.kind === 'target';
      const tooltip = dayTooltip(colours, () => '');
      return {
        data: {
          labels: bars.map(({ label }) => label),
          datasets: [
            ...(line
              ? [
                  {
                    type: 'line' as const,
                    label: line.name,
                    data: line.values,
                    borderColor: target ? colours.text : colours.accent,
                    backgroundColor: target ? colours.text : colours.accent,
                    borderWidth: target ? 2 : 3,
                    borderDash: target ? [5, 5] : [0.5, 6],
                    borderCapStyle: target ? ('butt' as const) : ('round' as const),
                    // One alone has no line to be seen by
                    pointRadius: bars.length === 1 ? 3 : 0,
                    stack: 'line',
                    order: 0,
                  },
                ]
              : []),
            ...this.series().map(({ name, colour, values }) => ({
              type: 'bar' as const,
              label: name,
              data: values,
              backgroundColor: colours[colour],
              // A hair of the page between two on top of each other
              borderColor: colours.page,
              borderWidth: this.series().length > 1 ? { top: 1 } : 0,
              borderRadius: 4,
              maxBarThickness: MAX_BAR,
              categoryPercentage: 0.9,
              barPercentage: 0.78,
              stack: 'bars',
              order: 1,
            })),
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          interaction: { mode: 'index', intersect: false },
          scales: {
            x: {
              stacked: true,
              grid: { display: false },
              border: { display: false },
              ticks: {
                color: colours.label,
                font: { family: colours.uiFont, size: 12 },
                maxRotation: 0,
                autoSkipPadding: 14,
              },
            },
            y: {
              ...valueScale(0, 0, colours, { callback: (value) => text(Number(value)) }),
              beginAtZero: true,
              stacked: true,
            },
          },
          plugins: {
            tooltip: {
              ...tooltip,
              callbacks: {
                title: (items: TooltipItem<'bar' | 'line'>[]) => {
                  const bar = bars[items[0]?.dataIndex ?? 0];
                  return length === 'day' ? shortDate(bar.from) : periodText(bar.from, bar.to);
                },
                label: ({ dataset, parsed }: TooltipItem<'bar' | 'line'>) =>
                  `${dataset.label} ${text(parsed.y ?? 0)} ${unit}`,
              },
            },
          },
        },
      };
    },
  );
}
