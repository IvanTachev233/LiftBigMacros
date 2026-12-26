import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { NutrientTarget, NutrientTargetKind, NutrientTargetsService } from '../../core/nutrient-targets.service';
import { FoodValue, NutrientName } from '../../core/nutrients';
import { Refusal, typedNumber } from '../../core/typed-number';
import { BottomSheetComponent } from '../../shared/ui/bottom-sheet.component';
import { ChipGroupComponent } from '../../shared/ui/chip-group.component';
import { LogSheet } from '../log/log-sheet';
import { KIND_NAMES, targetInWords } from './value-target';

// The API's limits, from its nutrient-target.dto.ts
const AMOUNT = { places: 3, min: 0.001, max: 100_000 };

/** (wording: draft — Ivan to confirm) */
const REASONS: Record<Refusal, string> = {
  empty: '',
  'not-a-number': 'Enter a number.',
  'too-many-decimals': `Use at most ${AMOUNT.places} decimal places.`,
  'below-min': 'Enter more than 0, or choose No target.',
  'above-max': 'Enter at most 100,000.',
};

/** Changes a nutrient's target: its kind and its amount a day */
@Component({
  selector: 'app-target-sheet',
  template: `
    <app-bottom-sheet
      [title]="value.title + ' target'"
      primaryLabel="Save"
      [primaryDisabled]="!ready()"
      [saving]="saving()"
      (primary)="submit()"
    >
      <form [attr.inert]="saving() ? '' : null" (ngSubmit)="submit()">
        <app-chip-group
          class="compact wrap"
          label="Kind of target"
          [options]="kinds"
          [value]="kind()"
          (valueChange)="kind.set($any($event))"
        />
        <ion-input
          class="input-field num"
          name="amount"
          [label]="'Amount a day (' + value.unit + ')'"
          labelPlacement="stacked"
          inputmode="decimal"
          autocomplete="off"
          aria-describedby="amount-error"
          [disabled]="kind() === 'NONE'"
          [value]="text()"
          (ionInput)="text.set($any($event).detail.value ?? '')"
        ></ion-input>
        @if (problem()) {
          <p class="field-error" id="amount-error" role="alert">{{ problem() }}</p>
        }
        <div class="default text-secondary">
          Default: {{ inWords(target.default, value.unit) }}
          <ion-button class="reset btn-text" fill="clear" (click)="toDefault()">Reset</ion-button>
        </div>
        @if (error()) {
          <p class="save-error field-error" role="alert">{{ error() }}</p>
        }
        <button type="submit" hidden></button>
      </form>
    </app-bottom-sheet>
  `,
  styles: `
    ion-input {
      margin-top: 12px;

      &.input-disabled {
        opacity: 0.5;
      }
    }

    .default {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-top: 4px;
    }

    .reset {
      --color: var(--text);
      --padding-end: 0;
      font-size: var(--fs-note);
    }
  `,
  standalone: true,
  imports: [IonicModule, FormsModule, BottomSheetComponent, ChipGroupComponent],
})
export class TargetSheetComponent extends LogSheet implements OnInit {
  private targets = inject(NutrientTargetsService);

  value!: FoodValue;
  target!: NutrientTarget;

  protected readonly inWords = targetInWords;
  protected readonly kinds = (['MIN', 'MAX', 'NONE'] as const).map((value) => ({ value, label: KIND_NAMES[value] }));
  protected readonly kind = signal<NutrientTargetKind>('NONE');
  protected readonly text = signal('');

  private amount = computed(() => typedNumber(this.text(), AMOUNT));
  protected readonly problem = computed(() => {
    const amount = this.amount();
    return this.kind() === 'NONE' || typeof amount === 'number' ? '' : REASONS[amount];
  });
  protected readonly ready = computed(
    () => !this.saving() && (this.kind() === 'NONE' || typeof this.amount() === 'number'),
  );

  ngOnInit() {
    this.fill(this.target);
  }

  protected toDefault() {
    this.fill(this.target.default);
  }

  protected submit() {
    if (!this.ready()) return;
    const [kind, amount] = [this.kind(), this.amount()];
    this.save(
      this.targets.save(this.value.name as NutrientName, {
        kind,
        amount: kind === 'NONE' || typeof amount !== 'number' ? null : amount,
      }),
    );
  }

  private fill({ kind, amount }: { kind: NutrientTargetKind; amount: number | null }) {
    this.kind.set(kind);
    this.text.set(amount === null ? '' : String(amount));
  }
}
