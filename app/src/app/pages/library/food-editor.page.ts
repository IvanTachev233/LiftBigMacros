import { Component, inject } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronDown, closeOutline } from 'ionicons/icons';
import { Observable } from 'rxjs';
import { FoodsService } from '../../core/foods.service';
import { NUTRIENTS, NUTRIENT_GROUPS } from '../../core/nutrients';
import { Editor, nameOf } from './editor';
import {
  FoodForm,
  MAX_SERVINGS,
  ServingFields,
  VALUE_FIELDS,
  dropServing,
  filledIn,
  formOf,
  isFull,
  isStarted,
  newForm,
  nutrientField,
  readForm,
  setPerServing,
} from './food-form';
import { Problems } from './typed-fields';

/** Makes a food, or changes the one whose id is in the address, then goes back */
@Component({
  selector: 'app-food-editor',
  templateUrl: './food-editor.page.html',
  styleUrls: ['./food-editor.page.scss'],
  standalone: true,
  imports: [IonicModule, FormsModule, NgTemplateOutlet],
})
export class FoodEditorPage extends Editor<FoodForm> {
  private foods = inject(FoodsService);

  readonly valueFields = VALUE_FIELDS;
  readonly maxServings = MAX_SERVINGS;
  readonly isFull = isFull;
  readonly isStarted = isStarted;
  readonly filledIn = filledIn;
  readonly nutrientField = nutrientField;
  readonly nutrientGroups = NUTRIENT_GROUPS.map((name) => ({
    name,
    nutrients: NUTRIENTS.filter(({ group }) => group === name),
  }));
  /** Whether the part with the nutrients is open */
  moreOpen = false;

  /** While the weight is being typed the values can't be checked against it */
  private weighing = false;

  constructor() {
    super();
    addIcons({ chevronDown, closeOutline });
    this.open(newForm());
  }

  protected formFor(id: string): FoodForm | null {
    const food = this.foods.foods()?.find((other) => other.id === id);
    return food ? formOf(food) : null;
  }

  protected loadLists(): Observable<unknown> {
    return this.foods.load();
  }

  setPer(form: FoodForm, per: string) {
    setPerServing(form, per === 'serving');
  }

  addServing(form: FoodForm) {
    const id = form.nextId++;
    form.servings.push({ id, name: '', grams: '' });
    // Once its fields are on the page
    setTimeout(() => this.focusFirst([`serving-name-${id}`]));
  }

  removeServing(form: FoodForm, serving: ServingFields) {
    dropServing(form, serving);
    // Its button had the focus
    this.host.nativeElement.querySelector<HTMLElement>('#servings-heading')?.focus();
  }

  enter(form: FoodForm, event: Event) {
    this.weighing = !!form.basis && nameOf(event) === `serving-grams-${form.basis.id}`;
  }

  override leave(event: Event) {
    this.weighing = false;
    super.leave(event);
  }

  problems(form: FoodForm): Problems {
    const problems = this.shown(readForm(form).problems);
    if (this.weighing) {
      for (const { key } of VALUE_FIELDS) delete problems[key];
      for (const { name } of NUTRIENTS) delete problems[nutrientField(name)];
    }
    return problems;
  }

  /** Opens the nutrients when one of them is wrong, so that its message is seen */
  protected override refuse(problems: Problems): boolean {
    this.moreOpen ||= NUTRIENTS.some(({ name }) => nutrientField(name) in problems);
    return super.refuse(problems);
  }

  protected override focusFirst(fields: string[]) {
    const isThere = this.host.nativeElement.querySelector(`ion-input[name="${fields[0]}"]`);
    if (isThere) super.focusFirst(fields);
    // Once the nutrients are on the page
    else setTimeout(() => super.focusFirst(fields));
  }

  delete() {
    this.deleteAndLeave('foods', this.foods.foods()?.find(({ id }) => id === this.id));
  }

  save() {
    if (!this.form || this.saving) return;
    const { food, problems } = readForm(this.form);
    this.submit(problems, () => this.foods.save(food, this.id ?? undefined));
  }
}
