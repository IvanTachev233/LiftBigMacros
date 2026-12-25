import { Component, DestroyRef, ElementRef, computed, effect, inject } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { IonRouterOutlet, IonicModule, NavController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';
import { AuthService } from '../../core/auth.service';
import { FoodsService } from '../../core/foods.service';
import { loadError, saveError } from '../../core/save-error';
import { focusField } from '../../shared/focus-field';
import {
  FoodForm,
  MAX_SERVINGS,
  Problems,
  ServingFields,
  VALUE_FIELDS,
  formOf,
  isFull,
  newForm,
  readForm,
  setPerServing,
} from './food-form';

/** Makes a food, or changes the one whose id is in the address, then goes back */
@Component({
  selector: 'app-food-editor',
  templateUrl: './food-editor.page.html',
  styleUrls: ['./food-editor.page.scss'],
  standalone: true,
  imports: [IonicModule, FormsModule, NgTemplateOutlet],
})
export class FoodEditorPage {
  private foods = inject(FoodsService);
  private authService = inject(AuthService);
  private navController = inject(NavController);
  private router = inject(Router);
  private outlet = inject(IonRouterOutlet, { optional: true });
  private host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id');
  readonly valueFields = VALUE_FIELDS;
  readonly maxServings = MAX_SERVINGS;
  readonly isFull = isFull;

  private userId = computed(() => this.authService.currentUser()?.id);
  private openedBy = this.userId();
  /** Whether what is on the page is the signed-in user's */
  readonly sameUser = computed(() => this.userId() === this.openedBy);

  /** Null until the food to change is there */
  form: FoodForm | null = this.id ? null : newForm();
  gone = false;
  saving = false;
  /** Why the food couldn't be loaded or saved */
  error = '';
  /** The fields that were left, whose problems are shown */
  private left = new Set<string>();
  /** While the weight is being typed the values can't be checked against it */
  private weighing = false;
  private destroyed = false;

  constructor() {
    addIcons({ closeOutline });
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));
    // Signing out opens Login itself
    effect(() => {
      if (this.userId() && !this.sameUser()) void this.navController.navigateRoot('/library');
    });
    if (this.id && !this.openFood()) this.load();
  }

  load() {
    this.error = '';
    this.foods.load().subscribe({
      next: () => (this.gone = !this.openFood()),
      error: (err: HttpErrorResponse) => (this.error = loadError(err)),
    });
  }

  private openFood(): boolean {
    const food = this.foods.foods()?.find(({ id }) => id === this.id);
    if (food) this.form = formOf(food);
    return !!food;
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

  leave(event: Event) {
    this.weighing = false;
    this.left.add(nameOf(event));
  }

  /** The problems to show: those of the fields that were left */
  problems(form: FoodForm): Problems {
    const { problems } = readForm(form);
    for (const field of Object.keys(problems)) {
      if (!this.left.has(field)) delete problems[field];
    }
    if (this.weighing) VALUE_FIELDS.forEach(({ key }) => delete problems[key]);
    return problems;
  }

  save() {
    if (!this.form || this.saving) return;
    const { food, problems } = readForm(this.form);
    const wrong = Object.keys(problems);
    if (wrong.length) {
      wrong.forEach((field) => this.left.add(field));
      this.focusFirst(wrong);
      return;
    }
    const { url } = this.router;
    const focused = document.activeElement as HTMLElement | null;
    this.saving = true;
    this.error = '';
    this.foods.save(food, this.id ?? undefined).subscribe({
      next: () => {
        // Not ionViewWillLeave, which also comes when a swipe back is given up. The
        // address alone could be that of the same form, opened again since
        if (!this.destroyed && this.router.url === url) this.goBack();
      },
      error: (err: HttpErrorResponse) => {
        this.saving = false;
        this.error = saveError(err);
        // The locked form lost it
        setTimeout(() => focused?.focus());
      },
    });
  }

  private focusFirst(fields: string[]) {
    const inputs = Array.from(this.host.nativeElement.querySelectorAll('ion-input'));
    void focusField(inputs.find((input) => fields.includes(input.getAttribute('name') ?? '')));
  }

  /** To the page this one was opened from, as its back button does */
  private goBack() {
    if (this.outlet?.canGoBack()) void this.outlet.pop();
    else void this.navController.navigateBack('/library');
  }
}

const nameOf = (event: Event) => (event.target as HTMLElement).getAttribute('name') ?? '';
