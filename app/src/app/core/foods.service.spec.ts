import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { Observable } from 'rxjs';
import { AuthService } from './auth.service';
import { clearStoredSession, fakeToken } from './auth.testing';
import { Food, FoodsService, SaveFood } from './foods.service';

describe('FoodsService', () => {
  let foods: FoodsService;
  let auth: AuthService;
  let http: HttpTestingController;
  let heard: string[];
  const url = '/api/foods';
  const noContent = { status: 204, statusText: 'No Content' };
  const serverError = { status: 500, statusText: 'Internal Server Error' };

  const values = { kcal: 370, proteinG: 13, fatG: 7, carbsG: 60 };
  const food = (id: string, name: string): Food => ({
    id,
    name,
    nutrition: { grams: 100, ...values },
    per100g: values,
    servings: [],
  });
  const typed = (name: string): SaveFood => ({ name, nutrition: { grams: 100, ...values }, servings: [] });
  const [apple, bread, oats] = [food('1', 'apple'), food('2', 'Bread'), food('3', 'Oats')];
  const names = (list: Food[] | null) => list && list.map(({ name }) => name);

  /** Sends the request and notes in `heard` what its caller is told */
  const send = (request: Observable<unknown>) =>
    request.subscribe({
      next: () => heard.push('answer'),
      error: () => heard.push('error'),
      complete: () => heard.push('end'),
    });
  const load = (...list: Food[]) => {
    send(foods.load());
    http.expectOne({ method: 'GET', url }).flush(list);
  };
  const loadRecent = (recent: Food[], frequent: Food[]) => {
    send(foods.loadRecent());
    http.expectOne({ method: 'GET', url: `${url}/recent` }).flush(recent);
    http.expectOne({ method: 'GET', url: `${url}/frequent` }).flush(frequent);
  };
  const signIn = (id: string) => auth.setSession(fakeToken({ id }), `r-${id}`);

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    foods = TestBed.inject(FoodsService);
    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
    heard = [];
    signIn('u1');
  });

  // No spec leaves a request open: a save or a delete asks for nothing else
  afterEach(() => {
    http.verify();
    clearStoredSession();
  });

  it('searches foods and products by a text', () => {
    const answer = { recent: [apple], own: [bread], products: [] };
    let found: unknown;
    foods.search('b&b 50%').subscribe((result) => (found = result));
    const req = http.expectOne(({ url: asked }) => asked === '/api/food-search');
    expect(req.request.method).toBe('GET');
    expect(req.request.urlWithParams).toBe('/api/food-search?q=b%26b%2050%25');
    req.flush(answer);
    expect(found).toEqual(answer);
  });

  it('has the copy of a product among the own foods at once', () => {
    load(apple, oats);
    send(foods.copyProduct('5000000000001'));
    http.expectOne({ method: 'POST', url: '/api/products/5000000000001/copy' }).flush(bread);
    expect(heard).toEqual(['answer', 'end', 'answer', 'end']);
    expect(names(foods.foods())).toEqual(['apple', 'Bread', 'Oats']);
  });

  it('asks for the copy by any barcode', () => {
    send(foods.copyProduct('50/1?2'));
    http.expectOne('/api/products/50%2F1%3F2/copy').flush(bread);
    expect(heard).toEqual(['answer', 'end']);
  });

  it('has no lists until they are loaded, then those of the API', () => {
    expect([foods.foods(), foods.recent(), foods.frequent()]).toEqual([null, null, null]);
    load(apple, bread);
    expect(foods.foods()).toEqual([apple, bread]);
    expect(foods.recent()).toBeNull();
    loadRecent([bread], [apple, bread]);
    expect(foods.recent()).toEqual([bread]);
    expect(foods.frequent()).toEqual([apple, bread]);
  });

  it('keeps the lists it has when loading them again fails, and says so', () => {
    load(apple);
    heard = [];
    send(foods.load());
    http.expectOne(url).flush(null, serverError);
    expect(heard).toEqual(['error']);
    expect(foods.foods()).toEqual([apple]);
  });

  describe('saving', () => {
    it('posts a new food and puts it in its place by name, whatever its case', () => {
      load(apple, oats);
      send(foods.save(typed('bread')));
      const req = http.expectOne({ method: 'POST', url });
      expect(req.request.body).toEqual(typed('bread'));
      expect(names(foods.foods())).toEqual(['apple', 'Oats']);
      req.flush(food('9', 'bread'));
      expect(names(foods.foods())).toEqual(['apple', 'bread', 'Oats']);
    });

    it('orders foods of the same name by id', () => {
      load(food('2', 'Oats'), food('4', 'oats'));
      send(foods.save(typed('OATS')));
      http.expectOne(url).flush(food('3', 'OATS'));
      expect(foods.foods()?.map(({ id }) => id)).toEqual(['2', '3', '4']);
    });

    it('puts an edited food in place of the old one in every list, moving it only in its own', () => {
      load(apple, bread, oats);
      loadRecent([bread, apple], [oats, bread]);
      send(foods.save(typed('Toast'), '2'));
      const toast = food('2', 'Toast');
      http.expectOne({ method: 'PUT', url: `${url}/2` }).flush(toast);
      expect(foods.foods()).toEqual([apple, oats, toast]);
      expect(foods.recent()).toEqual([toast, apple]);
      expect(foods.frequent()).toEqual([oats, toast]);
    });

    it('does not take a new food for a recent one', () => {
      loadRecent([], []);
      send(foods.save(typed('Oats')));
      http.expectOne(url).flush(oats);
      expect(foods.recent()).toEqual([]);
      // Not loaded yet, so it can't be a list of one either
      expect(foods.foods()).toBeNull();
    });

    it('changes nothing when it fails, and passes the error on', () => {
      load(apple);
      heard = [];
      send(foods.save(typed('Oats')));
      http.expectOne(url).flush(null, serverError);
      expect(heard).toEqual(['error']);
      expect(foods.foods()).toEqual([apple]);
    });
  });

  it('takes a deleted food out of every list once it is deleted', () => {
    load(apple, bread);
    loadRecent([bread, apple], [bread]);
    send(foods.delete('2'));
    const req = http.expectOne({ method: 'DELETE', url: `${url}/2` });
    expect(foods.foods()).toEqual([apple, bread]);
    req.flush(null, noContent);
    expect(foods.foods()).toEqual([apple]);
    expect(foods.recent()).toEqual([apple]);
    expect(foods.frequent()).toEqual([]);
  });

  it('hides a food from every list and a search until Undo, but not from the recipes that have it', () => {
    load(apple, bread);
    loadRecent([bread, apple], [bread]);
    foods.hide('2');
    expect([foods.foods(), foods.recent(), foods.frequent()]).toEqual([[apple], [apple], []]);
    expect(foods.foodsWithHidden()).toEqual([apple, bread]);
    let found: unknown;
    foods.search('br').subscribe((result) => (found = result));
    http.expectOne(({ url: asked }) => asked === '/api/food-search').flush({ recent: [bread], own: [bread, apple], products: [] });
    expect(found).toEqual({ recent: [], own: [apple], products: [] });
    load(apple, bread);
    expect(foods.foods()).toEqual([apple]);
    foods.restore('2');
    expect([foods.foods(), foods.recent(), foods.frequent()]).toEqual([[apple, bread], [bread, apple], [bread]]);
  });

  it('counts a food that is already gone as deleted', () => {
    load(apple, bread);
    send(foods.delete('2'));
    http.expectOne(`${url}/2`).flush(null, { status: 404, statusText: 'Not Found' });
    expect(foods.foods()).toEqual([apple]);
  });

  describe('an answer older than a change', () => {
    it('does not undo a save or a delete', () => {
      send(foods.load());
      const list = http.expectOne({ method: 'GET', url });
      send(foods.loadRecent());
      const recent = http.expectOne(`${url}/recent`);
      const frequent = http.expectOne(`${url}/frequent`);

      send(foods.save(typed('Bread')));
      http.expectOne({ method: 'POST', url }).flush(bread);
      send(foods.save(typed('Zucchini'), '1'));
      const zucchini = food('1', 'Zucchini');
      http.expectOne(`${url}/1`).flush(zucchini);
      send(foods.delete('3'));
      http.expectOne(`${url}/3`).flush(null, noContent);

      list.flush([apple, oats]);
      recent.flush([oats, apple]);
      frequent.flush([apple]);
      expect(foods.foods()).toEqual([bread, zucchini]);
      expect(foods.recent()).toEqual([zucchini]);
      expect(foods.frequent()).toEqual([zucchini]);
    });

    it('leaves a list asked for after the change as the API answers it', () => {
      load(apple);
      send(foods.save(typed('Bread')));
      http.expectOne({ method: 'POST', url }).flush(bread);
      // Deleted on another device meanwhile
      load(apple);
      expect(foods.foods()).toEqual([apple]);
    });
  });

  describe('when the user changes', () => {
    it('empties the lists, on signing out and for someone else', () => {
      load(apple);
      loadRecent([apple], [apple]);
      signIn('u2');
      expect([foods.foods(), foods.recent(), foods.frequent()]).toEqual([null, null, null]);

      load(bread);
      spyOn(auth as unknown as { openLogin: () => void }, 'openLogin');
      auth.logout();
      http.expectOne('/api/auth/logout').flush(null, noContent);
      expect(foods.foods()).toBeNull();
    });

    it('drops what a search or a copy of the user before is answered', () => {
      send(foods.search('bread'));
      send(foods.copyProduct('5000000000001'));
      const [search, copy] = http.match(() => true);
      signIn('u2');
      load();
      heard = [];
      search.flush({ recent: [], own: [apple], products: [] });
      copy.flush(oats);
      expect(heard).toEqual(['end', 'end']);
      expect(foods.foods()).toEqual([]);
    });

    it('keeps the lists when the session is only renewed', () => {
      load(apple);
      auth.setSession(fakeToken({ id: 'u1', jti: 'renewed' }), 'r2');
      expect(foods.foods()).toEqual([apple]);
    });

    for (const outcome of ['an answer', 'an error'] as const) {
      it(`drops ${outcome} to a request of the user before, telling its caller only that it ended`, () => {
        send(foods.load());
        send(foods.loadRecent());
        send(foods.save(typed('Oats')));
        send(foods.delete('1'));
        const requests = http.match(() => true);
        expect(requests.length).toBe(5);
        signIn('u2');
        load(bread);
        loadRecent([bread], [bread]);
        heard = [];
        for (const req of requests) {
          if (req.cancelled) continue;
          if (outcome === 'an error') req.flush(null, serverError);
          else if (req.request.method === 'GET') req.flush([apple]);
          else req.flush(req.request.method === 'POST' ? oats : null);
        }
        expect(heard).toEqual(['end', 'end', 'end', 'end']);
        expect([foods.foods(), foods.recent(), foods.frequent()]).toEqual([[bread], [bread], [bread]]);
      });
    }
  });
});
