import { Component, computed, input, model } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { PartialValues, roundTo } from '../../core/nutrition';
import { ChipGroupComponent } from '../../shared/ui/chip-group.component';
import { AmountUnit, readAmount, shownKcal, weightOf } from './amount';
import { MacrosComponent } from './macros.component';

/** An amount in grams or servings, and what it comes to */
@Component({
  selector: 'app-amount-fields',
  template: `
    @if (units().length > 1) {
      <app-chip-group label="Unit" [options]="options()" [value]="unit().id" (valueChange)="choose($event)" />
    }
    <div>
      <ion-input
        class="input-field num"
        name="amount"
        labelPlacement="stacked"
        inputmode="decimal"
        autocomplete="off"
        aria-describedby="amount-error"
        [label]="unit().field"
        [value]="text()"
        (ionInput)="text.set($any($event).detail.value ?? '')"
        (ionFocus)="selectAll($event)"
      ></ion-input>
      @if (problem()) {
        <p class="field-error" id="amount-error" role="alert">{{ problem() }}</p>
      }
    </div>
    <div class="preview" aria-live="polite">
      @if (values(); as values) {
        <span class="preview-kcal">{{ about() ? 'About ' : '' }}<span class="num">{{ kcal() }}</span> kcal</span>
        <app-macros [values]="values" />
      }
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    // As high without a preview, so the sheet stays as it is while typing
    .preview {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
      min-height: 32px;
    }

    .preview-kcal {
      color: var(--text-2);

      .num {
        font-size: var(--fs-num-card);
        font-weight: 600;
      }
    }
  `,
  standalone: true,
  imports: [IonicModule, ChipGroupComponent, MacrosComponent],
})
export class AmountFieldsComponent {
  readonly units = input.required<AmountUnit[]>();
  readonly unit = model.required<AmountUnit>();
  readonly text = model.required<string>();
  /** What the amount comes to; null while it is refused */
  readonly values = input.required<PartialValues | null>();
  readonly about = input(false);
  /** Why the entry can't have this amount, when the amount alone is right */
  readonly refused = input('');

  protected readonly options = computed(() => this.units().map(({ id, label }) => ({ value: id, label })));
  protected readonly kcal = computed(() => shownKcal(this.values()?.kcal ?? 0));
  protected readonly problem = computed(() => {
    const amount = readAmount(this.unit(), this.text());
    return typeof amount === 'string' ? amount : this.refused();
  });

  /** The amount stays the same weight, as near as the decimals of the unit allow (draft — Ivan to confirm) */
  protected choose(id: string | null) {
    const unit = this.units().find((other) => other.id === id)!;
    if (unit === this.unit()) return;
    const amount = readAmount(this.unit(), this.text());
    const grams = typeof amount === 'number' ? weightOf(this.unit(), amount) : null;
    if (grams !== null && unit.grams !== null) this.text.set(String(roundTo(grams / unit.grams, unit.limits.places)));
    this.unit.set(unit);
  }

  /** So that typing replaces the amount */
  protected async selectAll(event: Event) {
    (await (event.target as HTMLIonInputElement).getInputElement()).select();
  }
}
