import { Component, computed, input } from '@angular/core';

/** The target's place on the bar, which leaves room to show what goes over it */
const TARGET_AT = 80;

/**
 * A bar against a target: a mark at 80%, and the end at 125% of the target.
 * For one to stay below (`max`), what is after the mark is hatched.
 * `before` is what the value comes on top of, in grey. The figures beside it
 * say the same, so screen readers skip it.
 */
@Component({
  selector: 'app-target-bar',
  template: `
    <span class="fills">
      @if (max()) {
        <span class="hatch"></span>
      }
      @if (start() > 0) {
        <span class="before" [style.width.%]="start()"></span>
      }
      @if (value() > 0) {
        <span
          class="value"
          [class]="colour()"
          [class.after]="start() > 0"
          [class.sliver]="start() < 99"
          [style.left.%]="start()"
          [style.width.%]="end() - start()"
        ></span>
      }
    </span>
    <span class="mark"></span>
  `,
  styles: `
    :host {
      --bar-height: 10px;
      --bar-surface: var(--surface);
      position: relative;
      display: block;
      height: var(--bar-height);
      border-radius: calc(var(--bar-height) / 2);
      background: var(--track);
    }

    .fills {
      position: absolute;
      inset: 0;
      overflow: hidden;
      border-radius: inherit;
    }

    .hatch {
      position: absolute;
      inset: 0 0 0 80%;
      background: repeating-linear-gradient(135deg, transparent 0 4px, var(--mid) 4px 5.5px);
    }

    .before,
    .value {
      position: absolute;
      inset-block: 0;
      left: 0;
      box-sizing: border-box;
      border-radius: inherit;
    }

    .before {
      border-radius: 0;
      background: var(--mid);
    }

    .value {
      background: var(--mid);

      &.kcal {
        background: var(--text);
      }

      &.protein {
        background: var(--macro-protein);
      }

      &.fat {
        background: var(--macro-fat);
      }

      &.carbs {
        background: var(--macro-carbs);
      }

      // Apart from what was there before it, and seen however small it is
      &.after {
        border-left: 2px solid var(--bar-surface);
        border-radius: 0;

        &.sliver {
          min-width: 5px;
        }
      }
    }

    .mark {
      position: absolute;
      top: -4px;
      bottom: -4px;
      left: calc(80% - 3px);
      width: 2px;
      border: solid var(--bar-surface);
      border-width: 0 2px;
      background: var(--text);
      box-sizing: content-box;
    }
  `,
  host: { 'aria-hidden': 'true' },
  standalone: true,
})
export class TargetBarComponent {
  readonly value = input.required<number>();
  readonly target = input.required<number>();
  readonly before = input(0);
  readonly max = input(false);
  readonly colour = input<'kcal' | 'protein' | 'fat' | 'carbs' | 'other'>('kcal');

  private place = (amount: number) =>
    this.target() > 0 ? Math.min(100, (TARGET_AT * amount) / this.target()) : amount > 0 ? 100 : 0;
  protected readonly start = computed(() => this.place(this.before()));
  protected readonly end = computed(() => this.place(this.before() + this.value()));
}
