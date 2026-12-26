import { Component, input } from '@angular/core';

/** How a legend's key is drawn: a square for bars, else a line, some with a marker on it */
export type LegendKey =
  | 'protein'
  | 'fat'
  | 'carbs'
  | 'bar'
  | 'band'
  | 'line'
  | 'thin'
  | 'dots'
  | 'dashed'
  | 'dotted'
  | 'target'
  | 'confident'
  | 'updating'
  | 'on-pause';

export interface LegendItem {
  key: LegendKey;
  name: string;
}

/** What the lines, bars and markers of a chart stand for */
@Component({
  selector: 'app-chart-legend',
  template: `
    <ul class="legend">
      @for (item of items(); track item.key) {
        <li><span class="key" [class]="item.key" aria-hidden="true"></span>{{ item.name }}</li>
      }
    </ul>
  `,
  styles: `
    .legend {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 6px 12px;
      margin: 14px 0 0;
      padding: 0;
      list-style: none;
      font-size: var(--fs-axis);
      line-height: calc(16 / 12);
      color: var(--text-2);
    }

    li {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .key {
      --line: transparent;
      --size: 2px;
      position: relative;
      width: 20px;
      height: 12px;
      background: linear-gradient(var(--line), var(--line)) center / 100% var(--size) no-repeat;

      &::before {
        content: none;
        position: absolute;
        inset: 2px 6px;
        box-sizing: border-box;
        border: 2px solid var(--accent-text);
        border-radius: 50%;
        background: var(--bg);
      }
    }

    :is(.confident, .updating, .on-pause) {
      --line: var(--accent-text);

      &::before {
        content: '';
      }
    }

    .confident::before {
      background: var(--accent-text);
    }

    .on-pause::before {
      border-radius: 0;
    }

    .line {
      --line: var(--text);
      --size: 3px;
    }

    .thin,
    .dots {
      --line: var(--mid);
    }

    :is(.dots, .target)::before {
      content: '';
      border-color: var(--text);
    }

    .dots::before {
      background: var(--text);
    }

    :is(.dashed, .dotted) {
      height: 0;
      border-top: 2px dashed var(--text-2);
    }

    .dotted {
      border-top: 3px dotted var(--accent-text);
    }

    .band {
      background: var(--expenditure-range);
    }

    :is(.bar, .protein, .fat, .carbs) {
      width: 10px;
      height: 10px;
      border-radius: 2px;
      background: var(--mid);
    }

    .protein {
      background: var(--macro-protein);
    }

    .fat {
      background: var(--macro-fat);
    }

    .carbs {
      background: var(--macro-carbs);
    }
  `,
  standalone: true,
})
export class ChartLegendComponent {
  readonly items = input.required<LegendItem[]>();
}
