import { Component, computed, inject, input } from '@angular/core';
import { ChartConfiguration, LineController, LineElement, LinearScale, PointElement, Tooltip } from 'chart.js';
import { BaseChartDirective, provideCharts } from 'ng2-charts';
import { ThemeService } from '../../core/theme.service';
import { shortDate } from '../log/days';
import { at, chartColours, dateScale, dayTooltip, valueScale } from '../trends/date-chart';
import { weightText } from '../trends/weight-text';

export interface GoalDay {
  date: string;
  trendKg: number;
  plannedKg: number;
}

/**
 * Trend weight over the dashed line of where the goal had it. For a goal that
 * still holds, `target` is where that line is to end: today gets a dot, and the
 * target a ring.
 */
@Component({
  selector: 'app-goal-chart',
  template: `
    <div class="chart">
      <canvas
        baseChart
        type="line"
        role="img"
        [attr.aria-label]="label()"
        [data]="config().data"
        [options]="config().options"
      ></canvas>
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
      registerables: [LineController, LineElement, PointElement, LinearScale, Tooltip],
    }),
  ],
})
export class GoalChartComponent {
  private theme = inject(ThemeService);

  /** At least one, in date order */
  readonly days = input.required<GoalDay[]>();
  readonly target = input<{ date: string; kg: number } | null>(null);

  private ends = computed(() => {
    const days = this.days();
    return { first: days[0], last: days[days.length - 1] };
  });

  protected readonly label = computed(() => {
    const { first, last } = this.ends();
    return (
      `Trend weight against the planned line, ${shortDate(first.date)} to ${shortDate(last.date)}. ` +
      `Trend ${weightText(first.trendKg)} to ${weightText(last.trendKg)} kg, planned ${weightText(last.plannedKg)} kg.`
    );
  });

  readonly config = computed<Pick<ChartConfiguration<'line'>, 'data' | 'options'>>(() => {
    // Anew for each theme
    this.theme.dark();
    const colours = chartColours();
    const days = this.days();
    const { first, last } = this.ends();
    const target = this.target();
    const weights = days
      .map(({ trendKg }) => trendKg)
      .concat(days.map(({ plannedKg }) => plannedKg))
      .concat(target ? [target.kg] : []);
    const line = (label: string, of: (day: GoalDay) => number, colour: string) => ({
      label,
      data: days.map((day) => ({ x: at(day.date), y: of(day) })),
      borderColor: colour,
      backgroundColor: colour,
      pointRadius: 0,
    });
    const planned = line('Planned', ({ plannedKg }) => plannedKg, colours.label);
    return {
      data: {
        // The first is drawn on top
        datasets: [
          {
            ...line('Trend', ({ trendKg }) => trendKg, colours.text),
            borderWidth: 3.25,
            pointRadius: days.map((day) => (target && day === last ? 5 : 0)),
            clip: 6,
          },
          {
            ...planned,
            data: target ? [...planned.data, { x: at(target.date), y: target.kg }] : planned.data,
            borderWidth: 2,
            borderDash: [5, 5],
            pointRadius: [...days.map(() => 0), 4.5],
            pointBackgroundColor: colours.page,
            pointBorderColor: colours.text,
            pointBorderWidth: 2,
            clip: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        interaction: { mode: 'index', intersect: false },
        scales: {
          x: dateScale(first.date, target?.date ?? last.date, colours),
          y: valueScale(Math.min(...weights) - 0.2, Math.max(...weights) + 0.2, colours, {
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
