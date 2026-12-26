import { Component, computed, input } from '@angular/core';
import { Values } from '../../core/nutrition';
import { plainNumber } from './goal-text';

/** How calories are split: a bar with the grams of each macro below it */
@Component({
  selector: 'app-macro-split',
  template: `
    <span class="split-bar macro-split" aria-hidden="true">
      @for (macro of macros(); track macro.id) {
        <span [class]="macro.id" [style.flex-grow]="macro.kcal"></span>
      }
    </span>
    <span class="split-grams">
      @for (macro of macros(); track macro.id) {
        <span class="with-unit"
          ><span class="swatch" [class]="macro.id" aria-hidden="true"></span>{{ macro.name }}
          <span class="num">{{ macro.grams }}</span> g</span
        >&ngsp;
      }
    </span>
  `,
  styles: `
    :host {
      display: block;
    }

    .split-bar {
      display: flex;
      gap: 2px;
      height: 8px;
      margin: 9px 0 8px;
      overflow: hidden;
      border-radius: 4px;
      background: var(--track);

      span {
        flex-basis: 0;
      }
    }

    .split-grams {
      display: flex;
      justify-content: space-between;

      .num {
        font-size: var(--fs-num-inline);
      }
    }

    .swatch {
      margin-inline-end: 5px;
    }
  `,
  standalone: true,
})
export class MacroSplitComponent {
  /** Null while there are none to show */
  readonly values = input.required<Values | null>();

  protected readonly macros = computed(() => {
    const values = this.values();
    const of = (id: string, name: string, grams: number | undefined, kcalPerG: number) => ({
      id,
      name,
      grams: grams === undefined ? '–' : plainNumber(grams, 0),
      kcal: (grams ?? 0) * kcalPerG,
    });
    return [
      of('protein', 'Protein', values?.proteinG, 4),
      of('fat', 'Fat', values?.fatG, 9),
      of('carbs', 'Carbs', values?.carbsG, 4),
    ];
  });
}
