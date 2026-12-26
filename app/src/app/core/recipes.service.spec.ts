import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { Observable } from 'rxjs';
import { OATS, foodFrom } from '../pages/library/food.testing';
import { recipeFrom } from '../pages/library/recipe.testing';
import { AuthService } from './auth.service';
import { clearStoredSession, fakeToken } from './auth.testing';
import { Recipe, RecipesService, SaveRecipe } from './recipes.service';

describe('RecipesService', () => {
  let recipes: RecipesService;
  let auth: AuthService;
  let http: HttpTestingController;
  let heard: string[];
  const url = '/api/recipes';
  const noContent = { status: 204, statusText: 'No Content' };
  const serverError = { status: 500, statusText: 'Internal Server Error' };

  const oats = foodFrom('f1', OATS);
  const recipe = (id: string, name: string) => recipeFrom(id, { name, of: [[oats, 100]] });
  const typed = (name: string): SaveRecipe => ({
    name,
    servings: 4,
    cookedGrams: null,
    ingredients: [{ foodId: 'f1', grams: 100 }],
  });
  const [curry, soup, stew] = [recipe('1', 'curry'), recipe('2', 'Soup'), recipe('3', 'Stew')];

  /** Sends the request and notes in `heard` what its caller is told */
  const send = (request: Observable<unknown>) =>
    request.subscribe({
      next: () => heard.push('answer'),
      error: () => heard.push('error'),
      complete: () => heard.push('end'),
    });
  const load = (...list: Recipe[]) => {
    send(recipes.load());
    http.expectOne({ method: 'GET', url }).flush(list);
  };
  const signIn = (id: string) => auth.setSession(fakeToken({ id }), `r-${id}`);

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    recipes = TestBed.inject(RecipesService);
    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
    heard = [];
    signIn('u1');
  });

  afterEach(() => {
    http.verify();
    clearStoredSession();
  });

  it('has none until they are loaded, and keeps them when loading again fails', () => {
    expect(recipes.recipes()).toBeNull();
    load(curry, stew);
    expect(recipes.recipes()).toEqual([curry, stew]);
    heard = [];
    send(recipes.load());
    http.expectOne(url).flush(null, serverError);
    expect(heard).toEqual(['error']);
    expect(recipes.recipes()).toEqual([curry, stew]);
  });

  it('posts a new recipe and puts it in its place by name', () => {
    load(curry, stew);
    send(recipes.save(typed('Soup')));
    const req = http.expectOne({ method: 'POST', url });
    expect(req.request.body).toEqual(typed('Soup'));
    req.flush(soup);
    expect(recipes.recipes()).toEqual([curry, soup, stew]);
  });

  it('puts a changed recipe in place of the old one, with the ingredients of the answer', () => {
    load(curry, stew);
    send(recipes.save(typed('Zucchini soup'), '1'));
    const answer = { ...recipe('1', 'Zucchini soup'), ingredients: recipe('new', '').ingredients };
    http.expectOne({ method: 'PUT', url: `${url}/1` }).flush(answer);
    expect(recipes.recipes()).toEqual([stew, answer]);
  });

  for (const [name, outcome] of [
    ['takes a deleted recipe out of the list', noContent],
    ['counts one that is already gone as deleted', { status: 404, statusText: 'Not Found' }],
  ] as const) {
    it(name, () => {
      load(curry, stew);
      send(recipes.delete('1'));
      const req = http.expectOne({ method: 'DELETE', url: `${url}/1` });
      expect(recipes.recipes()).toEqual([curry, stew]);
      req.flush(null, outcome);
      expect(recipes.recipes()).toEqual([stew]);
    });
  }

  it('hides a recipe until Undo, also when the list is loaded again', () => {
    load(curry, stew);
    recipes.hide('1');
    expect(recipes.recipes()).toEqual([stew]);
    load(curry, stew);
    expect(recipes.recipes()).toEqual([stew]);
    recipes.restore('1');
    expect(recipes.recipes()).toEqual([curry, stew]);
  });

  it('does not lose a save or a delete to an older answer', () => {
    send(recipes.load());
    const list = http.expectOne({ method: 'GET', url });
    send(recipes.save(typed('Soup')));
    http.expectOne({ method: 'POST', url }).flush(soup);
    send(recipes.delete('3'));
    http.expectOne(`${url}/3`).flush(null, noContent);
    list.flush([curry, stew]);
    expect(recipes.recipes()).toEqual([curry, soup]);
  });

  it('is empty for another user, whose list no older answer reaches', () => {
    load(curry);
    send(recipes.load());
    send(recipes.save(typed('Soup')));
    const [get, post] = http.match(() => true);
    signIn('u2');
    expect(recipes.recipes()).toBeNull();
    load(stew);
    heard = [];
    get.flush([curry]);
    post.flush(null, serverError);
    expect(heard).toEqual(['end', 'end']);
    expect(recipes.recipes()).toEqual([stew]);
  });
});
