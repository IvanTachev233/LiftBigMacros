import { Component, booleanAttribute, input } from '@angular/core';

/** Today's weight on the way from the start to the target or, with `range`, in and around a range */
@Component({
  selector: 'app-goal-bar',
  template: `
    <div class="bar-now with-unit">
      <span [style.left.%]="place()"><span class="num">{{ now() }}</span> kg now</span>
    </div>
    <div [class]="range() ? 'range-bar' : 'done-bar'" aria-hidden="true">
      @if (range()) {
        <span class="range"></span>
      } @else {
        <span class="done" [style.width.%]="place()"></span>
      }
      <span class="knob" [style.left.%]="place()"></span>
    </div>
    <div class="bar-ends">
      @for (end of ends(); track end.name) {
        <p class="with-unit"><span class="num">{{ end.kg }}</span> kg <span class="end-name">{{ end.name }}</span></p>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }

    .bar-now {
      // The figure keeps clear of the card's edges at both ends of the bar
      position: relative;
      height: 24px;
      margin: 12px 34px 0;

      > span {
        position: absolute;
        transform: translateX(-50%);
        color: inherit;
      }

      .num {
        font-size: var(--fs-num-row);
      }
    }

    .done-bar,
    .range-bar {
      position: relative;
      margin: 5px 0 7px;

      span {
        position: absolute;
      }
    }

    .done-bar {
      height: 10px;
      border-radius: 5px;
      background: var(--track);

      .done {
        inset: 0 auto 0 0;
        border-radius: inherit;
        background: var(--text);
      }

      .knob {
        top: -4px;
        width: 18px;
        height: 18px;
        margin-left: -9px;
        box-sizing: border-box;
        border: 4px solid var(--surface);
        border-radius: 50%;
        background: var(--text);
        box-shadow: 0 0 0 2px var(--text);
      }
    }

    .range-bar {
      height: 22px;
      border-radius: 11px;
      background: var(--surface-2);

      .range {
        inset: 0 25%;
        border: solid var(--text);
        border-width: 0 2px;
        background: var(--chip-line);
      }

      .knob {
        top: 4px;
        width: 14px;
        height: 14px;
        margin-left: -7px;
        border-radius: 50%;
        background: var(--text);
        box-shadow: 0 0 0 3px var(--chip-line);
      }
    }

    .bar-ends {
      display: flex;
      justify-content: space-between;

      p {
        margin: 0;
      }

      p:last-child {
        text-align: end;
      }

      .num {
        font-size: var(--fs-body);
        line-height: calc(22 / 15);
      }

      .end-name {
        display: block;
        color: inherit;
        line-height: calc(16 / 13);
      }

      // Under the two ends of the range, at a quarter and three quarters
      :host([range]) & p {
        width: 50%;
        text-align: center;
      }
    }
  `,
  standalone: true,
})
export class GoalBarComponent {
  readonly now = input.required<string>();
  /** In percent of the bar, on which a range has the middle half */
  readonly place = input.required<number>();
  readonly ends = input.required<{ kg: string; name: string }[]>();
  readonly range = input(false, { transform: booleanAttribute });
}
