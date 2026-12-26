import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { trashOutline } from 'ionicons/icons';
import { Observable, of, switchMap } from 'rxjs';
import { EntryChange, FoodLogService, LogEntry } from '../../core/food-log.service';
import { Food } from '../../core/foods.service';
import { GoalsService } from '../../core/goals.service';
import { localDay } from '../../core/local-date';
import { Nutrients, nutrientsOfPart } from '../../core/nutrients';
import { PartialValues, Values, roundTo, sumOf, valuesForGrams, valuesOfPart } from '../../core/nutrition';
import { Recipe } from '../../core/recipes.service';
import { ChipGroupComponent } from '../../shared/ui/chip-group.component';
import { back } from '../../shared/ui/icons';
import {
  AmountUnit,
  GRAMS_UNIT,
  Measured,
  NO_QUICK_ADD,
  QuickAddText,
  entryAmount,
  entryName,
  foodUnits,
  quickAddText,
  readAmount,
  readQuickAdd,
  recipeUnits,
  recipeValues,
  shown,
  shownKcal,
  tooMuch,
  usualAmount,
  weightOf,
} from './amount';
import { ImpactComponent } from './impact.component';
import { LogSheet } from './log-sheet';
import { NutrientListComponent } from './nutrient-list.component';

/** Calories for each gram, for a macro's share of them */
const KCAL_PER_G = { proteinG: 4, fatG: 9, carbsG: 4 };

/**
 * One window for adding a food, a recipe, a product or a quick add, and for
 * changing a logged entry. Confirms with the entry as saved; closes as 'edit'
 * for the food or recipe itself, or as 'delete' for the entry, which the page
 * then does.
 */
@Component({
  selector: 'app-food-window',
  templateUrl: './food-window.component.html',
  styleUrls: ['./food-window.component.scss'],
  standalone: true,
  imports: [IonicModule, FormsModule, ChipGroupComponent, ImpactComponent, NutrientListComponent],
})
export class FoodWindowComponent extends LogSheet implements OnInit {
  private log = inject(FoodLogService);
  private goals = inject(GoalsService);

  /** To add: one of these, or none for a quick add */
  food?: Food | Measured;
  recipe?: Recipe;
  /** For a product, which is logged as the own food that this makes of it */
  copy?: () => Observable<Food>;
  /** To change, in place of the ones above */
  entry?: LogEntry;
  date!: string;
  /** Of what is added; an entry has its own */
  time!: string;

  protected quick = false;
  protected title = '';
  protected readonly entryTime = signal('');
  protected readonly units = signal<AmountUnit[]>([]);
  protected readonly unit = signal(GRAMS_UNIT);
  protected readonly text = signal('');
  protected readonly quickText = signal(NO_QUICK_ADD);
  /** The amount is being typed, for which the bar makes room */
  protected readonly typing = signal(false);
  protected readonly scrolled = signal(false);
  /** The entry's amount and unit before any change */
  private before: { amount: number; unit: AmountUnit } | null = null;

  protected readonly shown = shown;
  protected readonly shownKcal = shownKcal;
  protected readonly options = computed(() => this.units().map(({ id, label }) => ({ value: id, label })));
  protected readonly macroFields: { key: 'proteinG' | 'fatG' | 'carbsG'; label: string }[] = [
    { key: 'proteinG', label: 'Protein (g)' },
    { key: 'fatG', label: 'Fat (g)' },
    { key: 'carbsG', label: 'Carbs (g)' },
  ];

  /** Null while it is refused */
  private readonly amount = computed(() => {
    const amount = readAmount(this.unit(), this.text());
    return typeof amount === 'number' ? amount : null;
  });
  protected readonly unitText = computed(() => (this.quick ? 'kcal' : this.unit().short(this.amount())));
  protected readonly quickAdd = computed(() => readQuickAdd(this.quickText()));

  /** How much of the whole recipe, of 100 g or of the entry the amount is */
  private readonly part = computed<{ part: number; whole: number } | null>(() => {
    const amount = this.amount();
    if (amount === null || this.quick) return null;
    const unit = this.unit();
    if (this.recipe) return { part: amount, whole: unit === GRAMS_UNIT ? this.recipe.cookedGrams! : this.recipe.servings };
    if (!this.entry) return { part: weightOf(unit, amount)!, whole: 100 };
    if (this.sameAmount(amount)) return { part: 1, whole: 1 };
    const { grams, recipe } = this.entry;
    return grams === null
      ? { part: amount, whole: recipe!.servingCount! }
      : { part: weightOf(unit, amount)!, whole: grams };
  });

  /**
   * What the amount comes to; null while it is refused. That of a changed entry
   * is worked out from its rounded values, as the API doesn't give those of
   * 100 g it was logged with, so it can be a little off what will be stored
   */
  protected readonly values = computed<PartialValues | null>(() => {
    if (this.quick) return this.quickValues();
    const [amount, part] = [this.amount(), this.part()];
    if (amount === null || !part) return null;
    if (this.recipe) return recipeValues(this.recipe, this.unit(), amount);
    // A food and a recipe always have all three macros
    if (this.entry) return valuesOfPart(this.entry as Values, part.part, part.whole);
    return valuesForGrams(this.food!.per100g, part.part);
  });

  protected readonly nutrients = computed<Nutrients>(() => {
    const part = this.part();
    const whole = (this.recipe?.totals ?? this.entry ?? this.food?.per100g)?.nutrients;
    return part ? nutrientsOfPart(whole, part.part, part.whole) : {};
  });
  protected get incomplete() {
    return this.recipe?.incompleteNutrients ?? this.entry?.incompleteNutrients ?? [];
  }

  protected readonly summary = computed(() => {
    const values = this.values();
    return (
      [
        { id: 'protein', name: 'Protein', key: 'proteinG' },
        { id: 'fat', name: 'Fat', key: 'fatG' },
        { id: 'carbs', name: 'Carbs', key: 'carbsG' },
      ] as const
    ).map(({ id, name, key }) => {
      const grams = values?.[key] ?? null;
      const share = grams !== null && values!.kcal > 0 ? (grams * KCAL_PER_G[key]) / values!.kcal : null;
      return {
        id,
        name,
        grams: grams === null ? '–' : shown(grams, grams >= 1000 ? 0 : 1),
        known: grams !== null,
        share: share === null ? '–' : `${Math.round(share * 100)}%`,
      };
    });
  });

  protected readonly ingredients = computed(() => {
    const part = this.part();
    if (!this.recipe || !part) return [];
    return this.recipe.ingredients.map(({ id, name, grams, kcal }) => ({
      id,
      name,
      grams: shown(roundTo((grams * part.part) / part.whole, 1)),
      kcal: shownKcal((kcal * part.part) / part.whole),
    }));
  });

  /** Of the food or recipe itself, whatever the amount */
  protected readonly references: { name: string; values: Values }[] = [];

  protected readonly targets = computed(() => this.goals.on(this.date)?.targets ?? null);
  /** The day without this food; null while another day is shown or it isn't loaded */
  protected readonly dayBefore = computed(() => {
    const day = this.log.day();
    return day?.date === this.date ? sumOf(day.entries.filter(({ id }) => id !== this.entry?.id)) : null;
  });
  /** (wording: draft — Ivan to confirm) */
  protected get beforeLabel(): string {
    if (this.entry) return 'Rest of day';
    return this.date === localDay() ? 'Today so far' : 'Day so far';
  }

  /** Why the amount is refused, for under its field */
  protected readonly problem = computed(() => {
    if (this.quick) return this.quickAdd().problems.kcal;
    const amount = readAmount(this.unit(), this.text());
    if (typeof amount === 'string') return amount;
    // A food is limited by its weight alone
    const isRecipe = !!this.recipe || this.entry?.kind === 'RECIPE';
    return isRecipe ? tooMuch(this.values() as Values) : '';
  });

  /** What saving would send of an entry; null while something is refused */
  protected readonly change = computed<EntryChange | null>(() => {
    const { entry } = this;
    if (!entry || !this.entryTime()) return null;
    const amount = this.quick ? this.quickAddChange(entry) : this.amountChange();
    if (!amount) return null;
    return this.entryTime() === entry.time ? amount : { ...amount, time: this.entryTime() };
  });

  protected readonly refused = computed(() => {
    if (this.entry) return !this.change();
    if (this.quick) return !this.quickAdd().quickAdd?.kcal;
    return this.amount() === null || !!this.problem();
  });

  constructor() {
    super();
    addIcons({ back, trashOutline });
  }

  ngOnInit() {
    const { entry, recipe, food } = this;
    if (entry) this.showEntry(entry);
    else if (recipe) {
      this.start(recipe.name, recipeUnits(recipe).reverse()[0], recipeUnits(recipe), 1);
      this.references.push({ name: 'Per serving', values: recipe.perServing });
      if (recipe.per100g) this.references.push({ name: 'Per 100 g', values: recipe.per100g });
    } else if (food) {
      const usual = usualAmount(food);
      this.start(food.name, usual.unit, foodUnits(food), usual.amount);
      this.references.push({ name: 'Per 100 g', values: food.per100g });
    } else {
      this.quick = true;
      this.title = 'Quick add';
    }
  }

  /** A quick add is typed, so it is ready for it; everything else can be read first */
  ionViewDidEnter() {
    if (this.quick && !this.entry) {
      void this.host.nativeElement.querySelector<HTMLIonInputElement>('ion-input[name="kcal"]')?.setFocus();
    }
  }

  /** The amount stays the same weight, as near as the decimals of the unit allow (draft — Ivan to confirm) */
  protected choose(id: string | null) {
    const unit = this.units().find((other) => other.id === id)!;
    if (unit === this.unit()) return;
    const amount = this.amount();
    const grams = amount === null ? null : weightOf(this.unit(), amount);
    if (grams !== null && unit.grams !== null) this.text.set(String(roundTo(grams / unit.grams, unit.limits.places)));
    this.unit.set(unit);
    // The next digit replaces the converted amount too, once the field shows it
    if (this.typing()) setTimeout(() => void this.selectAmount());
  }

  protected typeAmount(text: string | null | undefined) {
    if (this.quick) this.typeQuick('kcal', text);
    else this.text.set(text ?? '');
  }

  protected typeQuick(key: keyof QuickAddText, text: string | null | undefined) {
    this.quickText.update((typed) => ({ ...typed, [key]: text ?? '' }));
  }

  protected startTyping() {
    this.typing.set(true);
    void this.selectAmount();
  }

  protected submit() {
    if (this.refused() || this.saving()) return;
    if (this.entry) {
      const change = this.change()!;
      if (Object.keys(change).length) this.save(this.log.change(this.entry.id, change));
      else this.close('cancel');
    } else this.add();
  }

  protected cancel() {
    this.close('cancel');
  }

  protected edit() {
    this.close('edit');
  }

  protected delete() {
    this.close('delete');
  }

  private add() {
    const when = { date: this.date, time: this.time };
    if (this.quick) {
      this.save(this.log.quickAdd({ ...when, ...this.quickAdd().quickAdd! }));
      return;
    }
    const amount = this.amount()!;
    const unit = this.unit();
    if (this.recipe) {
      const recipeAmount = unit === GRAMS_UNIT ? { grams: amount } : { servingCount: amount };
      this.save(this.log.addRecipe({ ...when, recipeId: this.recipe.id, ...recipeAmount }));
      return;
    }
    const foodAmount = unit === GRAMS_UNIT ? { grams: amount } : { servingId: unit.id, servingCount: amount };
    const food = this.copy ? this.copy() : of(this.food as Food);
    this.save(food.pipe(switchMap(({ id }) => this.log.addFood({ ...when, foodId: id, ...foodAmount }))));
  }

  private showEntry(entry: LogEntry) {
    this.entryTime.set(entry.time);
    if (entry.kind === 'QUICK_ADD') {
      this.quick = true;
      this.title = entryName(entry);
      this.quickText.set(quickAddText(entry));
      return;
    }
    const { units, unit, amount } = entryAmount(entry);
    this.start(entryName(entry), unit, units, amount);
    this.before = { amount, unit: this.unit() };
  }

  private start(title: string, unit: AmountUnit, units: AmountUnit[], amount: number) {
    this.title = title;
    this.units.set(units);
    // The same object as in the list, by which the chips know it
    this.unit.set(units.find(({ id }) => id === unit.id)!);
    this.text.set(String(amount));
  }

  private quickValues(): PartialValues | null {
    const kcal = readQuickAdd({ ...NO_QUICK_ADD, kcal: this.quickText().kcal }).quickAdd?.kcal;
    if (kcal === undefined) return null;
    const { quickAdd } = this.quickAdd();
    return quickAdd ?? { kcal, proteinG: null, fatG: null, carbsG: null };
  }

  /** So that the first digit replaces the amount */
  private async selectAmount() {
    const field = this.host.nativeElement.querySelector<HTMLIonInputElement>('.amount-field');
    (await field?.getInputElement?.())?.select();
  }

  private sameAmount(amount: number): boolean {
    return amount === this.before?.amount && this.unit() === this.before.unit;
  }

  private amountChange(): EntryChange | null {
    const amount = this.amount();
    if (amount === null || this.problem()) return null;
    if (this.sameAmount(amount)) return {};
    return this.unit() === GRAMS_UNIT ? { grams: amount } : { servingCount: amount };
  }

  private quickAddChange(entry: LogEntry): EntryChange | null {
    const { quickAdd } = this.quickAdd();
    if (!quickAdd) return null;
    const { name, kcal, proteinG, fatG, carbsG } = entry;
    if (JSON.stringify(quickAdd) === JSON.stringify({ name, kcal, proteinG, fatG, carbsG })) return {};
    // One that was logged with 0 calories can still be changed otherwise
    return quickAdd.kcal === 0 && kcal !== 0 ? null : { quickAdd };
  }
}
