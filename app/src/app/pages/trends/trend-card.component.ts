import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForward } from 'ionicons/icons';

export const CARD_DAYS = 7;
// The line's own units, stretched to the card; it stays clear of the edges
const WIDTH = 100;
const HEIGHT = 40;
const EDGE = 4;

/**
 * A card with a line over the last seven days and the figure now. What is put
 * into it stands below the figure. One with a link opens it. (wording: draft —
 * Ivan to confirm)
 */
@Component({
  selector: 'app-trend-card',
  template: `
    <a [class]="kind() + '-card trend-card surface-card'" [routerLink]="link()">
      <h2 class="heading-section">{{ title() }}</h2>
      @if (figure(); as figure) {
        <span class="card-period text-secondary">Last 7 days</span>
        <svg [attr.viewBox]="viewBox" preserveAspectRatio="none" aria-hidden="true">
          @if (zero() && line().zeroY; as y) {
            <line class="zero" x1="0" [attr.y1]="y" x2="100" [attr.y2]="y" />
          }
          <polyline [class.dot]="line().isDot" [class.accent]="accent()" [attr.points]="line().points" />
        </svg>
      }
      <span class="card-foot">
        @if (figure(); as figure) {
          <span class="card-figure"><span class="num">{{ figure }}</span> {{ unit() }}</span>
        } @else {
          <span class="text-secondary">{{ empty() }}</span>
        }
        @if (link()) {
          <ion-icon name="chevron-forward" aria-hidden="true"></ion-icon>
        }
      </span>
      <ng-content />
    </a>
  `,
  styles: `
    :host {
      display: block;
    }

    .trend-card {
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

      &.accent {
        stroke: var(--accent-text);
      }

      &.dot {
        stroke-width: 8px;
      }
    }

    .zero {
      stroke: var(--mid);
      stroke-width: 1px;
      stroke-dasharray: 4 4;
      vector-effect: non-scaling-stroke;
    }

    .card-foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .card-figure {
      color: var(--text-2);

      .num {
        font-size: var(--fs-num-card);
        font-weight: 600;
        line-height: calc(30 / 22);
        color: var(--text);
      }
    }

    ion-icon {
      font-size: 18px;
      color: var(--text-2);
    }
  `,
  standalone: true,
  imports: [IonicModule, RouterLink],
})
export class TrendCardComponent {
  /** Names the card in its class */
  readonly kind = input.required<string>();
  readonly title = input.required<string>();
  readonly link = input<string | null>(null);
  /** One for each day up to today, in date order; only the last seven are drawn */
  readonly values = input.required<readonly (number | null)[]>();
  /** A smaller change than this doesn't fill the height, or a steady value would look wild */
  readonly minSpan = input.required<number>();
  /** Null when there is nothing to show yet */
  readonly figure = input.required<string | null>();
  readonly unit = input.required<string>();
  /** Stands in place of the figure */
  readonly empty = input.required<string>();
  /** For the expenditure's line only */
  readonly accent = input(false);
  /** Draws where zero is, and keeps it on the card */
  readonly zero = input(false);

  protected readonly viewBox = `0 0 ${WIDTH} ${HEIGHT}`;

  protected readonly line = computed(() => {
    const week = this.values().slice(-CARD_DAYS);
    const known = week.filter((value) => value !== null);
    const inView = this.zero() ? [...known, 0] : known;
    const [low, high] = [Math.min(...inView), Math.max(...inView)];
    const span = Math.max(high - low, this.minSpan());
    const middle = (low + high) / 2;
    const y = (value: number) => round(HEIGHT / 2 - ((value - middle) / span) * (HEIGHT - 2 * EDGE));
    // Fewer days than seven end at the right edge too, as the last one is today
    const x = (i: number) => round(WIDTH - EDGE - ((week.length - 1 - i) * (WIDTH - 2 * EDGE)) / (CARD_DAYS - 1));
    const points = week.map((value, i) => (value === null ? '' : `${x(i)},${y(value)}`)).filter((point) => point);
    const isDot = points.length === 1;
    // A line of one point has no length, and two in one place are a dot
    return { isDot, points: (isDot ? [...points, ...points] : points).join(' '), zeroY: y(0) };
  });

  constructor() {
    addIcons({ chevronForward });
  }
}

const round = (value: number) => Math.round(value * 100) / 100;
