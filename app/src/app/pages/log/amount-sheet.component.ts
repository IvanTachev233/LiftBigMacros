import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Observable, of, switchMap } from 'rxjs';
import { FoodLogService } from '../../core/food-log.service';
import { Food } from '../../core/foods.service';
import { valuesForGrams } from '../../core/nutrition';
import { Recipe } from '../../core/recipes.service';
import { BottomSheetComponent } from '../../shared/ui/bottom-sheet.component';
import {
  AmountUnit,
  GRAMS_UNIT,
  Measured,
  foodUnits,
  readAmount,
  recipeUnits,
  recipeValues,
  tooMuch,
  usualAmount,
  weightOf,
} from './amount';
import { AmountFieldsComponent } from './amount-fields.component';
import { LogSheet } from './log-sheet';

/** Adds an amount of a food or of a recipe to the log; confirms with the new entry */
@Component({
  selector: 'app-amount-sheet',
  template: `
    <app-bottom-sheet
      [title]="(recipe ?? food).name"
      primaryLabel="Add"
      [primaryDisabled]="amount() === null || !!refused() || saving()"
      [saving]="saving()"
      (primary)="add()"
    >
      <form [attr.inert]="saving() ? '' : null" (ngSubmit)="add()">
        <app-amount-fields
          [units]="units()"
          [(unit)]="unit"
          [(text)]="text"
          [values]="values()"
          [refused]="refused()"
        />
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

  /** One of the two */
  food!: Food | Measured;
  recipe?: Recipe;
  /** For a product, which is logged as the own food that this makes of it */
  copy?: () => Observable<Food>;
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
    if (amount === null) return null;
    return this.recipe
      ? recipeValues(this.recipe, this.unit(), amount)
      : valuesForGrams(this.food.per100g, weightOf(this.unit(), amount)!);
  });
  /** A food is limited by its weight alone */
  protected readonly refused = computed(() => {
    const values = this.values();
    return this.recipe && values ? tooMuch(values) : '';
  });

  ngOnInit() {
    if (this.recipe) {
      this.units.set(recipeUnits(this.recipe));
      this.unit.set(this.units()[0]);
      this.text.set('1');
      return;
    }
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
    if (amount === null || this.refused() || this.saving()) return;
    const unit = this.unit();
    const when = { date: this.date, time: this.time };
    if (this.recipe) {
      const recipeAmount = unit === GRAMS_UNIT ? { grams: amount } : { servingCount: amount };
      this.save(this.log.addRecipe({ ...when, recipeId: this.recipe.id, ...recipeAmount }));
      return;
    }
    const foodAmount = unit === GRAMS_UNIT ? { grams: amount } : { servingId: unit.id, servingCount: amount };
    const food = this.copy ? this.copy() : of(this.food as Food);
    this.save(food.pipe(switchMap(({ id }) => this.log.addFood({ ...when, foodId: id, ...foodAmount }))));
  }
}
