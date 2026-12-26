import { Component, computed, inject } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';
import { EMPTY, Observable, catchError, forkJoin, switchMap, throwError } from 'rxjs';
import { Food, FoodsService } from '../../core/foods.service';
import { RecipesService } from '../../core/recipes.service';
import { FullModalService } from '../../shared/ui/full-modal.service';
import { shownKcal } from '../log/amount';
import { SummaryComponent } from '../log/summary.component';
import { ValuesCardComponent } from '../log/values-card.component';
import { Editor } from './editor';
import { FoodPickerComponent, PickedFoods } from './food-picker.component';
import {
  FoodsById,
  IngredientFields,
  MAX_INGREDIENTS,
  RecipeForm,
  addIngredient,
  isFull,
  isStarted,
  newRecipeForm,
  readRecipe,
  recipeFormOf,
  relink,
} from './recipe-form';

/** Makes a recipe, or changes the one whose id is in the address, then goes back */
@Component({
  selector: 'app-recipe-editor',
  templateUrl: './recipe-editor.page.html',
  styleUrls: ['./recipe-editor.page.scss'],
  standalone: true,
  imports: [IonicModule, FormsModule, NgTemplateOutlet, SummaryComponent, ValuesCardComponent],
})
export class RecipeEditorPage extends Editor<RecipeForm> {
  private foods = inject(FoodsService);
  private recipes = inject(RecipesService);
  private fullModal = inject(FullModalService);

  readonly maxIngredients = MAX_INGREDIENTS;
  readonly shownKcal = shownKcal;
  readonly isFull = isFull;
  readonly isStarted = isStarted;

  /** Those too whose delete can still be undone: until then the recipe keeps them */
  private foodsById = computed<FoodsById>(() => new Map(this.foods.foodsWithHidden()?.map((food) => [food.id, food])));
  /** The foods there were when the form of a new one was opened from here */
  private foodsBefore: FoodsById | null = null;

  constructor() {
    super();
    addIcons({ closeOutline });
    this.open(newRecipeForm());
  }

  protected formFor(id: string): RecipeForm | null {
    const recipe = this.foods.foods() && this.savedRecipe(id);
    return recipe ? recipeFormOf(recipe) : null;
  }

  protected loadLists(): Observable<unknown> {
    return forkJoin([this.foods.load(), this.recipes.load()]);
  }

  private savedRecipe(id: string | null) {
    return this.recipes.recipes()?.find((other) => other.id === id);
  }

  private typed(form: RecipeForm) {
    return readRecipe(form, this.foodsById());
  }

  /** What is typed, with the problems to show */
  read(form: RecipeForm) {
    const read = this.typed(form);
    return { ...read, problems: this.shown(read.problems) };
  }

  /** Adds one food after another; each is on the page at once, however the picker is closed */
  async chooseFoods(form: RecipeForm) {
    const props = {
      add: (food: Food) => addIngredient(form, food).id,
      takeBack: (id: number) => (form.ingredients = form.ingredients.filter((other) => other.id !== id)),
      isFull: () => isFull(form),
    } satisfies PickedFoods;
    const { role } = await this.fullModal.open(FoodPickerComponent, { label: 'Add ingredient', props });
    if (role !== 'new-food') return;
    this.foodsBefore = this.foods.foods() && this.foodsById();
    void this.navController.navigateForward('/library/foods/new');
  }

  /** Back from the form of a new food, which becomes the next ingredient (draft — Ivan to confirm) */
  ionViewDidEnter() {
    const before = this.foodsBefore;
    this.foodsBefore = null;
    if (!before || !this.form) return;
    for (const [id, food] of this.foodsById()) if (!before.has(id)) this.add(this.form, food);
  }

  private add(form: RecipeForm, food: Food) {
    const { id } = addIngredient(form, food);
    // Once its field is on the page
    setTimeout(() => this.focusFirst([`grams-${id}`]));
  }

  remove(form: RecipeForm, ingredient: IngredientFields) {
    form.ingredients = form.ingredients.filter((other) => other !== ingredient);
    // Its button had the focus
    this.host.nativeElement.querySelector<HTMLElement>('#ingredients-heading')?.focus();
  }

  delete() {
    this.deleteAndLeave('recipes', this.savedRecipe(this.id));
  }

  save() {
    const { form } = this;
    if (!form || this.saving) return;
    this.submit(this.typed(form).problems, () =>
      this.send(form).pipe(
        catchError((err: HttpErrorResponse) => (err.status === 404 ? this.sendAgain(form, err) : throwError(() => err))),
      ),
    );
  }

  private send(form: RecipeForm): Observable<unknown> {
    return this.recipes.save(this.typed(form).recipe, this.id ?? undefined);
  }

  /**
   * A food was deleted on another device, or the answer to the last save was
   * lost and the ingredients have new ids. What was typed still holds, so it is
   * sent once more, unless a line can't be.
   */
  private sendAgain(form: RecipeForm, refused: HttpErrorResponse): Observable<unknown> {
    return this.loadLists().pipe(
      switchMap(() => {
        const saved = this.savedRecipe(this.id);
        if (this.id && !saved) return throwError(() => refused);
        relink(form, saved, this.foodsById());
        if (!this.refuse(this.typed(form).problems)) return this.send(form);
        this.saving = false;
        return EMPTY;
      }),
    );
  }
}
