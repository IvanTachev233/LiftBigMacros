import { Component, input } from '@angular/core';
import { CardView } from './card-view';

/** The small chart of a card, in the colours of the theme, with the text at its ends */
@Component({
  selector: 'app-card-chart',
  template: `
    <svg viewBox="0 0 141 52">
      @for (shape of view().shapes; track $index) {
        <path [attr.d]="shape.path" [attr.class]="shape.look" />
      }
    </svg>
    @if (view().labels; as labels) {
      @if (labels.target) {
        <span class="at-target">{{ labels.target }}</span>
      }
      @if (labels.start) {
        <span [class.above]="!labels.end">{{ labels.start }}</span>
      }
      @if (labels.end) {
        <span class="end">{{ labels.end }}</span>
      }
    }
  `,
  styles: `
    :host {
      position: relative;
      display: block;
    }

    svg {
      display: block;
      width: 100%;
      overflow: visible;
      opacity: var(--chart-opacity, 1);
    }

    path {
      fill: none;
      stroke-linecap: round;
      stroke-linejoin: round;
    }

    .dots,
    .value,
    .done {
      fill: var(--text);
    }

    .band {
      fill: var(--expenditure-range);
    }

    .expenditure-dots {
      fill: var(--accent-text);
    }

    .bar {
      fill: var(--mid);
    }

    .track {
      fill: var(--track);
    }

    .protein {
      fill: var(--macro-protein);
    }

    .fat {
      fill: var(--macro-fat);
    }

    .carbs {
      fill: var(--macro-carbs);
    }

    .other {
      fill: var(--text-2);
    }

    .expenditure,
    .expenditure-dotted {
      stroke: var(--accent-text);
      stroke-width: 2.5;
    }

    .trend {
      stroke: var(--text);
      stroke-width: 2.5;
    }

    .scale,
    .hatch {
      stroke: var(--mid);
      stroke-width: 1.6;
    }

    .missed {
      stroke: var(--chip-line);
      stroke-width: 1.5;
    }

    .half {
      stroke: var(--text);
      stroke-width: 1.5;
    }

    .mark {
      stroke: var(--text);
      stroke-width: 2.25;
    }

    // Around the mark, so that it stands apart from the bar
    .gap {
      stroke: var(--surface);
      stroke-width: 6;
      stroke-linecap: butt;
    }

    .expenditure-dotted {
      stroke-dasharray: 0.5 5;
    }

    .nothing {
      stroke: var(--mid);
      stroke-width: 2;
      stroke-dasharray: 0.5 7;
    }

    span {
      position: absolute;
      top: 70%;
      left: 0;
      font-size: var(--fs-axis);
      line-height: 14px;
      white-space: nowrap;
      color: var(--text-2);
    }

    .above,
    .at-target {
      top: 4px;
    }

    .at-target {
      right: 18.5%;
      left: auto;
    }

    .end {
      right: 0;
      left: auto;
    }
  `,
  standalone: true,
})
export class CardChartComponent {
  readonly view = input.required<CardView>();
}
