import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForward } from 'ionicons/icons';
import { TrendDay } from '../../core/weigh-ins.service';
import { weightText } from './weight-text';

const DAYS = 7;
// The line's own units, stretched to the card; it stays clear of the edges
const WIDTH = 100;
const HEIGHT = 40;
const EDGE = 4;
/** A smaller change than this doesn't fill the height, or a steady weight would look wild (draft — Ivan to confirm) */
const MIN_SPAN_KG = 0.5;

/** The trend weight now and over the last seven days; opens the weight chart. (wording: draft — Ivan to confirm) */
@Component({
  selector: 'app-weight-card',
  template: `
    <a class="weight-card surface-card" routerLink="/trends/weight">
      <h2 class="heading-section">Weight trend</h2>
      @if (now(); as now) {
        <span class="card-period text-secondary">Last 7 days</span>
        <svg [attr.viewBox]="viewBox" preserveAspectRatio="none" aria-hidden="true">
          <polyline [class.dot]="trend().length === 1" [attr.points]="points()" />
        </svg>
        <span class="card-foot">
          <span class="card-figure"><span class="num">{{ now }}</span> kg</span>
          <ion-icon name="chevron-forward" aria-hidden="true"></ion-icon>
        </span>
      } @else {
        <span class="card-foot">
          <span class="text-secondary">No weigh-ins yet</span>
          <ion-icon name="chevron-forward" aria-hidden="true"></ion-icon>
        </span>
      }
    </a>
  `,
  styles: `
    .weight-card {
      display: flex;
      flex-direction: column;
      color: var(--text);
      text-decoration: none;
    }

    svg {
      width: 100%;
      height: 56px;
      margin: 12px 0;
    }

    polyline {
      fill: none;
      stroke: var(--text);
      stroke-width: 2.5px;
      stroke-linecap: round;
      stroke-linejoin: round;
      vector-effect: non-scaling-stroke;

      &.dot {
        stroke-width: 8px;
      }
    }

    .card-foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .card-figure {
      color: var(--text-2);

      .num {
        font-size: 28px;
        font-weight: 600;
        line-height: 1;
        color: var(--text);
      }
    }

    ion-icon {
      font-size: 18px;
      color: var(--icon-muted);
    }
  `,
  standalone: true,
  imports: [IonicModule, RouterLink],
})
export class WeightCardComponent {
  readonly trend = input.required<TrendDay[]>();

  protected readonly viewBox = `0 0 ${WIDTH} ${HEIGHT}`;

  private week = computed(() => this.trend().slice(-DAYS).map(({ trendWeightKg }) => trendWeightKg));
  protected readonly now = computed(() => {
    const week = this.week();
    return week.length ? weightText(week[week.length - 1]) : null;
  });
  protected readonly points = computed(() => {
    const week = this.week();
    const [low, high] = [Math.min(...week), Math.max(...week)];
    const span = Math.max(high - low, MIN_SPAN_KG);
    const middle = (low + high) / 2;
    // Fewer days than seven end at the right edge too, as the last one is today
    const points = week.map((kg, i) => {
      const x = WIDTH - EDGE - ((week.length - 1 - i) * (WIDTH - 2 * EDGE)) / (DAYS - 1);
      const y = HEIGHT / 2 - ((kg - middle) / span) * (HEIGHT - 2 * EDGE);
      return `${round(x)},${round(y)}`;
    });
    // A line of one point has no length, and two in one place are a dot
    return (points.length === 1 ? [...points, ...points] : points).join(' ');
  });

  constructor() {
    addIcons({ chevronForward });
  }
}

const round = (value: number) => Math.round(value * 100) / 100;
