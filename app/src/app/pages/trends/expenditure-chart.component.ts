import { Component, computed, inject, input } from '@angular/core';
import {
  ChartConfiguration,
  Filler,
  LineController,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
} from 'chart.js';
import { BaseChartDirective, provideCharts } from 'ng2-charts';
import { EstimateState, ExpenditureDay } from '../../core/expenditure.service';
import { ThemeService } from '../../core/theme.service';
import { shortDate } from '../log/days';
import { ChartColours, at, chartColours, dateScale, dayTooltip, valueScale } from './date-chart';
import { STATE_NAMES, kcalText, rangeText } from './estimate-text';
import { StateMarkerComponent } from './state-marker.component';

/** A month has one for each day; more would run into each other on a phone (draft — Ivan to confirm) */
const MAX_MARKERS = 31;
/** Left free above and below the range (draft — Ivan to confirm) */
const ROOM_KCAL = 50;
/** How much of the accent the band has, as the last two digits of its colour */
const BAND_ALPHA = '38';

/** How a state is drawn (Ivan, 2026-12-24); StateMarkerComponent draws the same in CSS */
function markerOf(state: EstimateState, { label, page, accent }: ChartColours) {
  switch (state) {
    case 'ON_PAUSE':
      // Chart.js draws a square smaller than a circle of the same radius
      return { shape: 'rect', fill: label, outline: label, radius: 4.5 };
    case 'UPDATING':
      return { shape: 'circle', fill: page, outline: label, radius: 3.5 };
    case 'CONFIDENT':
      return { shape: 'circle', fill: accent, outline: accent, radius: 3.5 };
  }
}

/** Daily expenditure over the band of its range, each state with its marker, and a legend. A touch shows a day's figures */
@Component({
  selector: 'app-expenditure-chart',
  template: `
    <div class="chart">
      <canvas baseChart type="line" role="img" [attr.aria-label]="label()" [data]="config().data" [options]="config().options"></canvas>
    </div>
    <ul class="legend">
      @for (state of states; track state) {
        <li><app-state-marker [state]="state" />{{ stateNames[state] }}</li>
      }
      <li><span class="band" aria-hidden="true"></span>Range</li>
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
      gap: 4px 16px;
      margin: 12px 0 0;
      padding: 0;
      list-style: none;
      font-size: var(--fs-caption);
      color: var(--text-2);

      li {
        display: flex;
        align-items: center;
        gap: 6px;
      }
    }

    .band {
      width: 18px;
      height: 10px;
      background: var(--accent-text);
      opacity: 0.22;
    }
  `,
  standalone: true,
  imports: [BaseChartDirective, StateMarkerComponent],
  providers: [provideCharts({ registerables: [LineController, LineElement, PointElement, LinearScale, Filler, Tooltip] })],
})
export class ExpenditureChartComponent {
  private theme = inject(ThemeService);

  /** The days in the range that have an estimate, in date order; at least one */
  readonly days = input.required<ExpenditureDay[]>();
  readonly from = input.required<string>();
  readonly to = input.required<string>();

  protected readonly states: EstimateState[] = ['ON_PAUSE', 'UPDATING', 'CONFIDENT'];
  protected readonly stateNames = STATE_NAMES;

  protected readonly label = computed(() => {
    const days = this.days();
    const [first, last] = [days[0], days[days.length - 1]];
    const [from, to, low, high] = [first.estimateKcal, last.estimateKcal, last.lowKcal, last.highKcal].map(kcalText);
    return (
      `Expenditure with its range, ${shortDate(this.from())} to ${shortDate(this.to())}. ` +
      `From ${from} to ${to} kcal; now between ${low} and ${high} kcal, ${STATE_NAMES[last.state].toLowerCase()}.`
    );
  });

  readonly config = computed<Pick<ChartConfiguration<'line'>, 'data' | 'options'>>(() => {
    // Anew for each theme
    this.theme.dark();
    const colours = chartColours();
    const { accent } = colours;

    const days = this.days();
    const markers = days.map(({ state }) => markerOf(state, colours));
    // Counted back from the last day, so that the newest always has one
    const step = Math.ceil(days.length / MAX_MARKERS);
    const isMarked = (i: number) => (days.length - 1 - i) % step === 0;
    const line = (value: (day: ExpenditureDay) => number) => days.map((day) => ({ x: at(day.date), y: value(day) }));
    const edge = { borderWidth: 0, pointRadius: 0, pointHoverRadius: 0 };

    return {
      data: {
        // The first is drawn on top
        datasets: [
          {
            label: 'Expenditure',
            data: line(({ estimateKcal }) => estimateKcal),
            borderColor: accent,
            borderWidth: 2.5,
            pointStyle: markers.map(({ shape }) => shape),
            pointBackgroundColor: markers.map(({ fill }) => fill),
            pointBorderColor: markers.map(({ outline }) => outline),
            pointBorderWidth: 1.5,
            pointRadius: markers.map(({ radius }, i) => (isMarked(i) ? radius : 0)),
            pointHoverRadius: 6,
            // Whole at the edges too, where today's is
            clip: 6,
          },
          // Down to the one after it
          { label: 'High', data: line(({ highKcal }) => highKcal), fill: '+1', backgroundColor: accent + BAND_ALPHA, ...edge },
          { label: 'Low', data: line(({ lowKcal }) => lowKcal), ...edge },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        interaction: { mode: 'index', intersect: false },
        scales: {
          x: dateScale(this.from(), this.to(), colours),
          y: valueScale(
            Math.min(...days.map(({ lowKcal }) => lowKcal)) - ROOM_KCAL,
            Math.max(...days.map(({ highKcal }) => highKcal)) + ROOM_KCAL,
            colours,
            { precision: 0, callback: (value) => kcalText(Number(value)) },
          ),
        },
        plugins: {
          tooltip: {
            ...dayTooltip(colours, ({ dataIndex }) => {
              const day = days[dataIndex];
              return [`${kcalText(day.estimateKcal)} kcal`, `${rangeText(day)} kcal`, STATE_NAMES[day.state]];
            }),
            usePointStyle: true,
            // One item says it all
            filter: ({ dataset }) => dataset.label === 'Expenditure',
          },
        },
      },
    };
  });
}
