import { Component, computed, input } from '@angular/core';
import { FOOD_VALUES, FOOD_VALUE_GROUPS, FoodValue, NutrientName, Nutrients } from '../../core/nutrients';
import { PartialValues, Values } from '../../core/nutrition';
import { NutrientRow, NutrientRowsComponent, shownNutrient } from '../nutrition/nutrient-rows.component';
import { shown, shownKcal } from './amount';

/** The calories, macros and nutrients of an amount, against the day's targets when there are some */
@Component({
  selector: 'app-nutrient-list',
  template: `<app-nutrient-rows [groups]="groups()" [missing]="missing()" />`,
  standalone: true,
  imports: [NutrientRowsComponent],
})
export class NutrientListComponent {
  readonly values = input.required<PartialValues>();
  readonly nutrients = input.required<Nutrients>();
  /** Those whose value is "at least", as a food in it has none */
  readonly incomplete = input<readonly NutrientName[]>([]);
  readonly targets = input<Values | null>(null);

  private known = computed(() => ({ ...this.nutrients(), ...this.values() }) as Record<string, number | null>);
  // A macro that wasn't given is left out, as the food's own window says so
  protected readonly missing = computed(() =>
    FOOD_VALUES.filter(({ colour, name }) => colour === 'other' && this.known()[name] === undefined).map(
      ({ label }) => label,
    ),
  );
  protected readonly groups = computed(() =>
    FOOD_VALUE_GROUPS.map((group) => ({
      name: group,
      rows: FOOD_VALUES.filter((value) => value.group === group && typeof this.known()[value.name] === 'number').map(
        (value) => this.row(value),
      ),
    })).filter(({ rows }) => rows.length),
  );

  private row({ name, label, unit, colour }: FoodValue): NutrientRow {
    const amount = this.known()[name]!;
    const target = (this.targets() as Partial<Record<string, number>> | null)?.[name];
    const text = colour === 'kcal' ? shownKcal : shown;
    return {
      id: name,
      label,
      value: colour === 'kcal' ? shownKcal(amount) : shownNutrient(amount),
      unit,
      of: target
        ? { amount, target, shown: text(target), percent: `${Math.round((amount / target) * 100)}%` }
        : null,
      colour,
      atLeast: (this.incomplete() as readonly string[]).includes(name),
    };
  }
}
