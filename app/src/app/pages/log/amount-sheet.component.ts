import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FoodLogService } from '../../core/food-log.service';
import { Food } from '../../core/foods.service';
import { valuesForGrams } from '../../core/nutrition';
import { BottomSheetComponent } from '../../shared/ui/bottom-sheet.component';
import { AmountUnit, GRAMS_UNIT, foodUnits, readAmount, usualAmount, weightOf } from './amount';
import { AmountFieldsComponent } from './amount-fields.component';
import { LogSheet } from './log-sheet';

/** Adds an amount of a food to the log; confirms with the new entry */
@Component({
  selector: 'app-amount-sheet',
  template: `
    <app-bottom-sheet
      [title]="food.name"
      primaryLabel="Add"
      [primaryDisabled]="amount() === null || saving()"
      [saving]="saving()"
      (primary)="add()"
    >
      <form [attr.inert]="saving() ? '' : null" (ngSubmit)="add()">
        <app-amount-fields [units]="units()" [(unit)]="unit" [(text)]="text" [values]="values()" />
        @if (error()) {
          <p class="field-error" role="alert">{{ error() }}</p>
        }
        <!-- For Enter: the sheet's own button is outside the form -->
        <button type="submit" hidden></button>
      </form>
    </app-bottom-sheet>
  `,
  standalone: true,
  imports: [FormsModule, BottomSheetComponent, AmountFieldsComponent],
})
export class AmountSheetComponent extends LogSheet implements OnInit {
  private log = inject(FoodLogService);

  food!: Food;
  date!: string;
  time!: string;

  protected readonly units = signal<AmountUnit[]>([]);
  protected readonly unit = signal(GRAMS_UNIT);
  protected readonly text = signal('');

  protected readonly amount = computed(() => {
    const amount = readAmount(this.unit(), this.text());
    return typeof amount === 'number' ? amount : null;
  });
  protected readonly values = computed(() => {
    const amount = this.amount();
    return amount === null ? null : valuesForGrams(this.food.per100g, weightOf(this.unit(), amount)!);
  });

  ngOnInit() {
    const usual = usualAmount(this.food);
    this.units.set(foodUnits(this.food));
    // The same object as in the list, by which the chips know it
    this.unit.set(this.units().find(({ id }) => id === usual.unit.id)!);
    this.text.set(String(usual.amount));
  }

  /** Ready to type in, once the sheet has slid up */
  ionViewDidEnter() {
    void this.host.nativeElement.querySelector<HTMLIonInputElement>('ion-input[name="amount"]')?.setFocus();
  }

  protected add() {
    const amount = this.amount();
    if (amount === null || this.saving()) return;
    const unit = this.unit();
    this.save(
      this.log.addFood({
        date: this.date,
        time: this.time,
        foodId: this.food.id,
        ...(unit === GRAMS_UNIT ? { grams: amount } : { servingId: unit.id, servingCount: amount }),
      }),
    );
  }
}
