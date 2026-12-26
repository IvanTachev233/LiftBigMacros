import { Component, importProvidersFrom } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { RouteReuseStrategy, Router, provideRouter } from '@angular/router';
import { IonicModule, IonicRouteStrategy } from '@ionic/angular';
import { routes } from '../../app-routing.module';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { Food } from '../../core/foods.service';
import { Recipe, SaveRecipe } from '../../core/recipes.service';
import { BAR, OATS, foodFrom } from '../library/food.testing';
import { recipeFrom } from '../library/recipe.testing';
import { fakeDay, NO_GOAL, fakeRecipeEntry } from './log.testing';

@Component({ template: '<ion-app><ion-router-outlet></ion-router-outlet></ion-app>', imports: [IonicModule] })
class HostComponent {}

/** The app's own routes in Ionic's outlet, which keeps the pages below, with real modals */
describe('A new recipe', () => {
  let fixture: ComponentFixture<HostComponent>;
  let http: HttpTestingController;
  let own: Food[];
  let recipes: Recipe[];
  let logged: unknown[];

  const el = <T = HTMLElement>(selector: string) => document.querySelector(selector) as T | null;
  const names = (page: string) =>
    Array.from(document.querySelectorAll(`${page} .food-name`)).map((e) => e.textContent!.trim());
  const url = () => TestBed.inject(Router).url;

  const post = (to: string, body: unknown): unknown => {
    if (to === '/api/foods') {
      own = [...own, foodFrom(`f${own.length + 1}`, body as Parameters<typeof foodFrom>[1])];
      return own[own.length - 1];
    }
    if (to === '/api/recipes') {
      const { name, servings, cookedGrams, ingredients } = body as SaveRecipe;
      const of = ingredients.map((line): [Food, number] => [
        own.find(({ id }) => 'foodId' in line && id === line.foodId)!,
        line.grams,
      ]);
      recipes = [...recipes, recipeFrom('r1', { name, servings, cookedGrams, of })];
      return recipes[recipes.length - 1];
    }
    logged.push(body);
    return fakeRecipeEntry({ date: (body as { date: string }).date });
  };
  /** Answers whatever the pages ask for, as the API would */
  const answer = () => {
    for (const req of http.match(() => true)) {
      const { url: to, method, body } = req.request;
      if (req.cancelled) continue;
      if (method === 'POST') req.flush(post(to, body) as object);
      else if (to.startsWith('/api/goals/')) req.flush(NO_GOAL);
      else if (to.startsWith('/api/days/')) req.flush(fakeDay([], { date: to.slice('/api/days/'.length) }));
      else if (to === '/api/foods') req.flush(own);
      else if (to === '/api/recipes') req.flush(recipes);
      else req.flush([]);
    }
  };
  const until = async (what: string, met: () => unknown) => {
    for (let i = 0; i < 200; i++) {
      answer();
      fixture.detectChanges();
      if (met()) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    fail(`Never came: ${what}`);
  };
  const type = (selector: string, value: string) => {
    const input = el<HTMLIonInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new CustomEvent('ionInput', { detail: { value }, bubbles: true }));
  };

  beforeEach(async () => {
    own = [foodFrom('f1', OATS)];
    recipes = [];
    logged = [];
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter(routes),
        { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
        importProvidersFrom(IonicModule.forRoot({ animated: false })),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement);
    fixture.detectChanges();
    await TestBed.inject(Router).navigateByUrl('/library');
  });

  afterEach(async () => {
    await el<HTMLIonModalElement>('ion-modal')?.dismiss();
    fixture.destroy();
    (fixture.nativeElement as HTMLElement).remove();
    clearStoredSession();
  });

  it('is made in Library, with a food made on the way, and is in the add flow at once', async () => {
    await until('Library', () => names('app-library').length);
    el('app-library ion-segment')!.dispatchEvent(new CustomEvent('ionChange', { detail: { value: 'recipes' } }));
    await until('the recipes', () => el('app-library .empty-state'));
    el('app-library .empty-state .new-item')!.click();
    await until('the editor', () => el('app-recipe-editor .add-ingredient'));
    expect(url()).toBe('/library/recipes/new');
    type('app-recipe-editor ion-input[name="name"]', 'Muesli');
    type('app-recipe-editor ion-input[name="servings"]', '2');

    el('app-recipe-editor .add-ingredient')!.click();
    await until('the foods to pick from', () => names('app-food-picker').length);
    el('app-food-picker .row-button')!.click();
    el('app-food-picker .done')!.click();
    await until('the first ingredient', () => el('app-recipe-editor ion-input[name="grams-0"]') && !el('ion-modal'));
    type('app-recipe-editor ion-input[name="grams-0"]', '100');

    el('app-recipe-editor .add-ingredient')!.click();
    await until('the picker again', () => el('app-food-picker .new-food'));
    el('app-food-picker .new-food')!.click();
    await until('the form of a food', () => el('app-food-editor ion-input[name="name"]') && !el('ion-modal'));
    type('app-food-editor ion-input[name="name"]', BAR.name);
    for (const [name, value] of [['kcal', '400'], ['proteinG', '30'], ['fatG', '0'], ['carbsG', '40']]) {
      type(`app-food-editor ion-input[name="${name}"]`, value);
    }
    fixture.detectChanges();
    el('app-food-editor ion-footer .btn-primary')!.click();
    await until('the new food as an ingredient', () => el('app-recipe-editor ion-input[name="grams-1"]'));
    expect(url()).toBe('/library/recipes/new');
    type('app-recipe-editor ion-input[name="grams-1"]', '50');
    fixture.detectChanges();
    el('app-recipe-editor ion-footer .btn-primary')!.click();
    await until('the recipe in Library', () => names('app-library').includes('Muesli') && !el('app-recipe-editor'));

    await TestBed.inject(Router).navigateByUrl('/log');
    await until('the Log tab', () => el('app-log ion-footer .btn-primary'));
    el('app-log ion-footer .btn-primary')!.click();
    await until('the add flow', () => el('app-add-flow .chip'));
    Array.from(document.querySelectorAll<HTMLElement>('app-add-flow .chip'))
      .find((chip) => chip.textContent!.trim() === 'Recipes')!
      .click();
    await until('the recipe in the add flow', () => names('app-add-flow').join() === 'Muesli');
    el('app-add-flow .add-food')!.click();
    await until('the entry', () => logged.length);
    expect(logged[0]).toEqual(jasmine.objectContaining({ recipeId: 'r1', servingCount: 1 }));
  });
});
