import { Component, computed, model } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { QuickAddText, readQuickAdd } from './amount';

/** Calories, and an optional name and macros */
@Component({
  selector: 'app-quick-add-fields',
  template: `
    @for (field of fields; track field.key) {
      <div [class]="field.key">
        <ion-input
          class="input-field"
          [class.num]="field.num"
          labelPlacement="stacked"
          autocomplete="off"
          [attr.name]="field.key"
          [attr.aria-describedby]="field.key + '-error'"
          [label]="field.label"
          [inputmode]="field.key === 'name' ? 'text' : 'decimal'"
          [value]="text()[field.key]"
          (ionInput)="type(field.key, $any($event).detail.value)"
        ></ion-input>
        @if (problems()[field.key]; as problem) {
          <p class="field-error" [id]="field.key + '-error'" role="alert">{{ problem }}</p>
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 12px 8px;
    }

    .kcal,
    .name {
      grid-column: 1 / -1;
    }
  `,
  standalone: true,
  imports: [IonicModule],
})
export class QuickAddFieldsComponent {
  readonly text = model.required<QuickAddText>();

  protected readonly fields: { key: keyof QuickAddText; label: string; num: boolean }[] = [
    { key: 'kcal', label: 'Calories (kcal)', num: true },
    { key: 'name', label: 'Name (optional)', num: false },
    { key: 'proteinG', label: 'Protein (g)', num: true },
    { key: 'fatG', label: 'Fat (g)', num: true },
    { key: 'carbsG', label: 'Carbs (g)', num: true },
  ];
  protected readonly problems = computed(() => readQuickAdd(this.text()).problems);

  protected type(key: keyof QuickAddText, value: string | null | undefined) {
    this.text.update((text) => ({ ...text, [key]: value ?? '' }));
  }
}
