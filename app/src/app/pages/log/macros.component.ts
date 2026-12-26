import { Component, computed, input } from '@angular/core';
import { PartialValues } from '../../core/nutrition';
import { shown } from './amount';

/** "P 12 F 3 C 40" in small text, in full words for screen readers; a macro that wasn't given is left out */
@Component({
  selector: 'app-macros',
  template: `
    <span class="macros-shown" aria-hidden="true">
      @for (macro of macros(); track macro.name) {
        <span>{{ macro.name[0] }} {{ macro.grams }} </span>
      }
    </span>
    <span class="visually-hidden">
      @for (macro of macros(); track macro.name) {
        {{ macro.name }} {{ macro.grams }} g,
      }
    </span>
  `,
  styles: `
    .macros-shown {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 0 8px;
      white-space: pre;
    }

    span {
      font-size: var(--fs-caption);
      color: var(--text-2);
    }
  `,
  standalone: true,
})
export class MacrosComponent {
  readonly values = input.required<PartialValues>();

  protected readonly macros = computed(() => {
    const { proteinG, fatG, carbsG } = this.values();
    return Object.entries({ Protein: proteinG, Fat: fatG, Carbs: carbsG })
      .filter(([, grams]) => grams !== null)
      .map(([name, grams]) => ({ name, grams: shown(grams!) }));
  });
}
