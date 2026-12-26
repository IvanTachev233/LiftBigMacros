import { Component, input } from '@angular/core';

export interface ChartFigure {
  name: string;
  /** "at least" in front of it */
  before?: string;
  value: string;
  unit: string;
}

/** The two figures on top of a chart's page, over the dates they are of */
@Component({
  selector: 'app-chart-figures',
  template: `
    <div class="figures">
      @for (figure of figures(); track $index) {
        <p class="figure">
          <span class="figure-name">{{ figure.name }}</span>&ngsp;
          {{ figure.before }} <span class="num">{{ figure.value }}</span> {{ figure.unit }}
        </p>
      }
    </div>
    <p class="period">{{ dates() }}</p>
  `,
  styles: `
    .figures {
      display: flex;
      flex-wrap: wrap;
      gap: 0 40px;
    }

    p {
      margin: 0;
      font-size: var(--fs-note);
      line-height: calc(20 / 14);
      color: var(--text-2);
    }

    .figure {
      white-space: nowrap;

      .num {
        font-size: var(--fs-num-large);
        font-weight: 600;
        line-height: calc(46 / 34);
        color: var(--text);
      }
    }

    .figure-name {
      display: block;
      color: var(--text);
    }

    .period {
      margin-bottom: 14px;
    }
  `,
  standalone: true,
})
export class ChartFiguresComponent {
  readonly figures = input.required<ChartFigure[]>();
  readonly dates = input.required<string>();
}
