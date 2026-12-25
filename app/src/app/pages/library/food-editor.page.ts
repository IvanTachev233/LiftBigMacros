import { Component, inject } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';
import { Observable } from 'rxjs';
import { FoodsService } from '../../core/foods.service';
import { Editor, nameOf } from './editor';
import {
  FoodForm,
  MAX_SERVINGS,
  ServingFields,
  VALUE_FIELDS,
  formOf,
  isFull,
  newForm,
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

  /** While the weight is being typed the values can't be checked against it */
  private weighing = false;

  constructor() {
    super();
    addIcons({ closeOutline });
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
    form.servings = form.servings.filter((other) => other !== serving);
    // Its button had the focus
    this.host.nativeElement.querySelector<HTMLElement>('#servings-heading')?.focus();
  }

  enter(form: FoodForm, event: Event) {
    this.weighing = nameOf(event) === `serving-grams-${form.basis.id}`;
  }

  override leave(event: Event) {
    this.weighing = false;
    super.leave(event);
  }

  problems(form: FoodForm): Problems {
    const problems = this.shown(readForm(form).problems);
    if (this.weighing) VALUE_FIELDS.forEach(({ key }) => delete problems[key]);
    return problems;
  }

  save() {
    if (!this.form || this.saving) return;
    const { food, problems } = readForm(this.form);
    this.submit(problems, () => this.foods.save(food, this.id ?? undefined));
  }
}
