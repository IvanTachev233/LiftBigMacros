import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { FoodLogService } from '../../core/food-log.service';
import { GoalsService } from '../../core/goals.service';
import { Food, Product } from '../../core/foods.service';
import { Recipe, RecipesService } from '../../core/recipes.service';
import { loadError, saveError } from '../../core/save-error';
import { pageDriver } from '../../shared/page.testing';
import { FullModalService } from '../../shared/ui/full-modal.service';
import { NoticeService } from '../../shared/ui/notice.service';
import { recipeFrom } from '../library/recipe.testing';
import { AddFlowComponent, LeftFlow } from './add-flow.component';
import { FoodWindowComponent } from './food-window.component';
import {
  fakeDay,
  fakeEntry,
  fakeFood,
  fakeGoal,
  fakeProduct,
  fakeQuickAdd,
  fakeRecipeEntry,
  logProviders,
  NO_CONTENT,
  putInModal,
  SERVER_ERROR,
} from './log.testing';

describe('AddFlowComponent', () => {
  let fixture: ComponentFixture<AddFlowComponent>;
  let flow: ReturnType<typeof pageDriver>;
  let http: HttpTestingController;
  let log: FoodLogService;
  let dismiss: jasmine.Spy;
  let openWindow: jasmine.Spy;
  let error: jasmine.Spy;

  const TODAY = '2026-12-25';
  const bread = fakeFood('f1', 'Bread', [{ name: 'slice', grams: 40 }]);
  const oats = fakeFood('f2', 'Oats');
  const soup = fakeFood('f3', 'Soup');
  const addUrl = '/api/log-entries/food';

  const all = (selector: string) =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(selector));
  const plain = (el: Element) => el.textContent!.replace(/\s+/g, ' ').trim();
  const names = () => all('.food-name').map(plain);
  const usual = () => all('.food-usual').map(plain);
  /** What the line above the buttons says was added */
  const added = () => flow.text('.added-text');
  const plus = (name: string) =>
    all('.add-food').find((el) => el.getAttribute('aria-label')!.replace(/^Add /, '').startsWith(name)) as HTMLButtonElement;
  const chip = (label: string) => all('.chip').find((el) => el.textContent!.trim() === label)!;
  const search = (value: string) => {
    flow.el('ion-searchbar')!.dispatchEvent(new CustomEvent('ionInput', { detail: { value } }));
    fixture.detectChanges();
  };
  const searchUrl = '/api/food-search';
  /** The search the API is asked for once the typing has stopped */
  const asked = () => {
    jasmine.clock().tick(300);
    return http.expectOne(({ url }) => url === searchUrl);
  };
  const found = ({ recent = [] as Food[], own = [] as Food[], products = [] as Product[] } = {}) => {
    asked().flush({ recent, own, products });
    fixture.detectChanges();
  };
  /** The error a screen reader reads with the field, which Ionic moves into it once loaded */
  const described = (name: string) => {
    const field = flow.field(name)!;
    const id = (field.closest('[aria-describedby]') ?? field.querySelector('[aria-describedby]'))!.getAttribute('aria-describedby');
    return flow.text(`#${id}`);
  };
  const tick = async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
    fixture.detectChanges();
  };

  const open = (returning: LeftFlow | null = null) => {
    fixture = TestBed.createComponent(AddFlowComponent);
    Object.assign(fixture.componentInstance, { returning });
    ({ dismiss } = putInModal(fixture));
    flow = pageDriver(fixture);
    fixture.detectChanges();
  };
  const answer = ({
    own = [bread, oats, soup],
    recent = [oats, bread],
    frequent = [bread, oats],
    recipes = [] as Recipe[],
  } = {}) => {
    http.expectOne('/api/foods').flush(own);
    http.expectOne('/api/foods/recent').flush(recent);
    http.expectOne('/api/foods/frequent').flush(frequent);
    http.expectOne('/api/recipes').flush(recipes);
    fixture.detectChanges();
  };

  beforeEach(() => {
    jasmine.clock().install().mockDate(new Date(2026, 11, 25, 8, 5));
    TestBed.configureTestingModule({ providers: logProviders });
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    http = TestBed.inject(HttpTestingController);
    openWindow = spyOn(TestBed.inject(FullModalService), 'open').and.resolveTo({ role: 'cancel' });
    error = spyOn(TestBed.inject(NoticeService), 'error').and.resolveTo();
    log = TestBed.inject(FoodLogService);
    log.show(TODAY);
    log.load().subscribe();
    http.expectOne(`/api/days/${TODAY}`).flush(fakeDay());
  });

  afterEach(() => {
    http.verify();
    clearStoredSession();
    jasmine.clock().uninstall();
  });

  it('shows the recent foods first, with their usual amount and its calories', () => {
    open();
    answer();
    expect(names()).toEqual(['Oats', 'Bread']);
    expect(usual()).toEqual(['100 g 370 kcal', '1 × slice (40 g) 148 kcal']);
    chip('Frequent').click();
    fixture.detectChanges();
    expect(names()).toEqual(['Bread', 'Oats']);
    chip('All foods').click();
    fixture.detectChanges();
    expect(names()).toEqual(['Bread', 'Oats', 'Soup']);
  });

  it('shows all foods while none was logged', () => {
    open();
    answer({ recent: [], frequent: [] });
    expect(chip('All foods').getAttribute('aria-checked')).toBe('true');
    expect(names()).toEqual(['Bread', 'Oats', 'Soup']);
  });

  it('searches all own foods by name, and says when none matches', () => {
    open();
    answer();
    search('SO');
    expect(names()).toEqual(['Soup']);
    search('rice');
    // Not said before the products were searched too
    expect(flow.text('.no-foods')).toBeUndefined();
    found();
    expect(flow.text('.no-foods')).toBe('No food or recipe with that name. Add it with Quick add or New food.');
    search('');
    expect(names()).toEqual(['Oats', 'Bread']);
  });

  it('adds the usual amount with one tap, at the current time, and is on the day at once', () => {
    open();
    answer();
    plus('Bread').click();
    const req = http.expectOne({ method: 'POST', url: addUrl });
    expect(req.request.body).toEqual({ date: TODAY, time: '08:05', foodId: 'f1', servingId: 'f1-s1', servingCount: 1 });
    req.flush(fakeEntry({ id: 'n1', name: 'Bread', kcal: 148 }));
    fixture.detectChanges();
    expect(log.day()!.entries.map(({ id }) => id)).toEqual(['n1']);
    expect(log.day()!.totals.kcal).toBe(148);
    expect(added()).toBe('1 food added 148 kcal');
    expect(dismiss).not.toHaveBeenCalled();
  });

  it('adds one food after another, but none twice while its request runs', () => {
    open();
    answer();
    plus('Oats').click();
    fixture.detectChanges();
    expect(plus('Oats').disabled).toBeTrue();
    plus('Oats').click();
    plus('Bread').click();
    const [first, second] = http.match(addUrl);
    expect(first.request.body).toEqual({ date: TODAY, time: '08:05', foodId: 'f2', grams: 100 });
    first.flush(fakeEntry({ id: 'n1' }));
    second.flush(fakeEntry({ id: 'n2' }));
    fixture.detectChanges();
    expect(plus('Oats').disabled).toBeFalse();
    expect(log.day()!.entries.length).toBe(2);
  });

  it('keeps the time that was set for the next foods, and adds nothing without one', () => {
    open();
    answer();
    expect(flow.field('time')!.value).toBe('08:05');
    flow.fill({ time: '07:30' });
    for (const id of ['n1', 'n2']) {
      plus('Oats').click();
      const req = http.expectOne(addUrl);
      expect(req.request.body.time).toBe('07:30');
      req.flush(fakeEntry({ id }));
      fixture.detectChanges();
    }
    flow.fill({ time: '' });
    expect(flow.text('.field-error')).toBe('Enter a time.');
    expect(described('time')).toBe('Enter a time.');
    plus('Oats').click();
    http.expectNone(addUrl);
  });

  it('counts on each plus how often it was added, and what they come to together', () => {
    open();
    answer();
    const add = (name: string, id: string) => {
      plus(name).click();
      http.expectOne(addUrl).flush(fakeEntry({ id, kcal: 100.4 }));
      fixture.detectChanges();
    };
    const icon = (name: string) => plus(name).querySelector<HTMLIonIconElement>('ion-icon')?.name;
    expect(flow.el('.added-bar')).toBeNull();
    expect(icon('Oats')).toBe('add');
    add('Oats', 'n1');
    expect(icon('Oats')).toBe('checkmark');
    expect(plus('Oats').getAttribute('aria-label')).toBe('Oats, added 1 time. Add another');
    expect(added()).toBe('1 food added 100 kcal');
    add('Oats', 'n2');
    add('Bread', 'n3');
    expect(plain(plus('Oats'))).toBe('×2');
    expect(plus('Oats').getAttribute('aria-label')).toBe('Oats, added 2 times. Add another');
    expect(icon('Bread')).toBe('checkmark');
    expect(added()).toBe('3 foods added 301 kcal');
    // The line is there all the time, or a screen reader would not read it out
    expect(flow.el('app-added-bar > div')!.getAttribute('role')).toBe('status');
  });

  it('puts an answer that comes after it was closed on the day', () => {
    open();
    answer();
    plus('Bread').click();
    fixture.destroy();
    http.expectOne(addUrl).flush(fakeEntry({ id: 'n2' }));
    expect(log.day()!.entries.map(({ id }) => id)).toEqual(['n2']);
    http.match(() => true);
  });

  it('says how much is left of the calories of the day, once there is a target', () => {
    open();
    answer();
    const title = () => flow.text('.flow-title .text-secondary');
    expect(title()).toBe('Today');
    TestBed.inject(GoalsService).load(TODAY).subscribe();
    http.expectOne(`/api/goals/${TODAY}`).flush(fakeGoal());
    fixture.detectChanges();
    expect(title()).toBe('Today, 2,400 kcal left');
    for (const [kcal, left] of [
      [2219, '181 kcal left'],
      [200, '19 kcal over'],
    ] as const) {
      plus('Oats').click();
      http.expectOne(addUrl).flush(fakeEntry({ id: `n${kcal}`, kcal }));
      fixture.detectChanges();
      expect(title()).toBe(`Today, ${left}`);
    }
  });

  it('undoes the last add by deleting its entry, which comes back when that fails', () => {
    open();
    answer();
    for (const [name, id] of [['Bread', 'n1'], ['Oats', 'n2']]) {
      plus(name).click();
      http.expectOne(addUrl).flush(fakeEntry({ id }));
      fixture.detectChanges();
    }
    const undo = () => {
      flow.click('.undo-add');
      expect(log.day()!.entries.map(({ id }) => id)).toEqual(['n1']);
      expect(added()).toBe('1 food added 555 kcal');
      return http.expectOne({ method: 'DELETE', url: '/api/log-entries/n2' });
    };
    undo().flush({}, SERVER_ERROR);
    fixture.detectChanges();
    expect(log.day()!.entries.length).toBe(2);
    expect(added()).toBe('2 foods added 1,110 kcal');
    expect(error).toHaveBeenCalledOnceWith(saveError({ status: 500 } as never));
    undo().flush(null, NO_CONTENT);
    flow.click('.undo-add');
    http.expectOne({ method: 'DELETE', url: '/api/log-entries/n1' }).flush(null, NO_CONTENT);
    expect(log.day()!.entries).toEqual([]);
    expect(flow.el('.added-bar')).toBeNull();
    expect(plus('Oats').classList).not.toContain('added');
  });

  it('says so when a food could not be added, and lets it be tried again', () => {
    open();
    answer();
    plus('Oats').click();
    http.expectOne(addUrl).error(new ProgressEvent('offline'));
    fixture.detectChanges();
    expect(error).toHaveBeenCalledOnceWith(saveError({ status: 0 } as never));
    expect(added()).toBeUndefined();
    expect(plus('Oats').disabled).toBeFalse();
  });

  it('opens the window of a food by its row, and counts what was added there', async () => {
    open();
    answer();
    search('bre');
    openWindow.and.resolveTo({ role: 'confirm', data: fakeEntry({ name: 'Bread', kcal: 200 }) });
    flow.click('.food-row .row-button');
    expect(openWindow).toHaveBeenCalledOnceWith(FoodWindowComponent, {
      label: 'Bread',
      props: { food: bread, date: TODAY, time: '08:05' },
    });
    await tick();
    expect(added()).toBe('1 food added 200 kcal');
    expect(plus('Bread').classList).toContain('added');
    // Still what was searched for
    expect(names()).toEqual(['Bread']);
  });

  it('opens a quick add for the same day and time', async () => {
    open();
    answer();
    flow.click('.quick-add');
    expect(openWindow).toHaveBeenCalledOnceWith(FoodWindowComponent, {
      label: 'Quick add',
      props: { date: TODAY, time: '08:05' },
    });
    await tick();
    expect(added()).toBeUndefined();
    openWindow.and.resolveTo({ role: 'confirm', data: fakeQuickAdd({ kcal: 350 }) });
    flow.click('.quick-add');
    await tick();
    expect(added()).toBe('1 food added 350 kcal');
  });

  it('leaves for a new food, and shows it first on coming back, with the time as it was set', () => {
    open();
    answer();
    flow.fill({ time: '07:30' });
    flow.click('.new-food');
    const left = { url: '/library/foods/new', known: [bread, oats, soup], open: null, time: '07:30', tab: null, added: [] };
    expect(dismiss).toHaveBeenCalledOnceWith(left, 'leave');
    fixture.destroy();
    open({ ...left, known: [oats, bread] });
    http.expectOne('/api/foods').flush([bread, oats, soup]);
    http.expectOne('/api/recipes').flush([]);
    fixture.detectChanges();
    expect(names()).toEqual(['Soup', 'Oats', 'Bread']);
    expect(flow.field('time')!.value).toBe('07:30');
  });

  it('leaves to change a food, and comes back to its window and to what was added', async () => {
    open();
    answer();
    chip('All foods').click();
    fixture.detectChanges();
    plus('Oats').click();
    http.expectOne(addUrl).flush(fakeEntry({ id: 'n1' }));
    openWindow.and.resolveTo({ role: 'edit' });
    flow.click('.food-row .row-button');
    await tick();
    const [left, role] = dismiss.calls.mostRecent().args as [LeftFlow, string];
    expect(role).toBe('leave');
    expect(left.url).toBe('/library/foods/f1');
    fixture.destroy();
    http.match(() => true);

    openWindow.calls.reset();
    openWindow.and.resolveTo({ role: 'cancel' });
    open(left);
    const corrected = { ...bread, name: 'Rye' };
    http.expectOne('/api/foods').flush([oats, corrected, soup]);
    http.expectOne('/api/recipes').flush([]);
    fixture.detectChanges();
    expect(openWindow).toHaveBeenCalledOnceWith(FoodWindowComponent, {
      label: 'Rye',
      props: { food: corrected, date: TODAY, time: '08:05' },
    });
    expect(chip('All foods').getAttribute('aria-checked')).toBe('true');
    expect(added()).toBe('1 food added 555 kcal');
    expect(plus('Oats').classList).toContain('added');
  });

  it('asks for the recent foods again once foods were added and it closes', () => {
    open();
    answer();
    plus('Oats').click();
    http.expectOne(addUrl).flush(fakeEntry());
    fixture.destroy();
    expect(http.match(({ url }) => url.startsWith('/api/foods/')).length).toBe(2);
  });

  it('asks for them also when the answer to an add comes after it closed', () => {
    open();
    answer();
    plus('Oats').click();
    fixture.destroy();
    http.expectNone(({ url }) => url.startsWith('/api/foods/'));
    http.expectOne(addUrl).flush(fakeEntry());
    expect(http.match(({ url }) => url.startsWith('/api/foods/')).length).toBe(2);
  });

  it('offers to try again when the foods could not be loaded', () => {
    open();
    const [own, ...others] = http.match(({ method }) => method === 'GET');
    own.flush({}, SERVER_ERROR);
    expect(others.every(({ cancelled }) => cancelled)).toBeTrue();
    fixture.detectChanges();
    flow.click('.load-failed ion-button');
    answer();
    expect(names()).toEqual(['Oats', 'Bread']);
  });

  it('closes when another user signs in', () => {
    open();
    answer();
    TestBed.inject(AuthService).setSession(fakeToken({ id: 'u2' }), 'r2');
    fixture.detectChanges();
    expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'cancel');
    expect(names()).toEqual([]);
  });

  describe('the search', () => {
    const rye = fakeFood('f4', 'Rye bread');
    const loaf = fakeProduct('5000000000001', 'Soft white bread', 'Millstone');
    const rolls = fakeProduct('5000000000002', 'Bread rolls');
    const copyUrl = `/api/products/${loaf.barcode}/copy`;
    const copy = fakeFood('c1', 'Millstone Soft white bread');
    const stew = recipeFrom('r1', { name: 'Bread stew', servings: 1, of: [[oats, 100]] });

    /** Each part of the results under its heading */
    const parts = () =>
      all('.results').map((part) => [
        part.querySelector('.source')?.textContent?.trim(),
        Array.from(part.querySelectorAll('.food-name'), (el) => el.textContent!.trim()),
      ]);
    const lastPart = () => all('.results').slice(-1)[0];
    const openFound = () => {
      open();
      answer({ own: [bread, oats, rye, soup], recipes: [stew] });
      search('bread');
      found({ recent: [bread], own: [rye], products: [loaf, rolls] });
    };
    const links = (selector: string) =>
      all(`${selector} a`).map((el) => [el.textContent!.trim(), el.getAttribute('href'), el.getAttribute('target')]);

    it('says of every result where it comes from: recent foods first, products last', () => {
      openFound();
      expect(parts()).toEqual([
        ['Recent', ['Bread']],
        ['Your foods', ['Rye bread']],
        ['Recipes', ['Bread stew']],
        ['Products', ['Soft white bread', 'Bread rolls']],
      ]);
      const products = lastPart();
      expect(Array.from(products.querySelectorAll('.food-usual'), plain)).toEqual([
        'Millstone · 100 g 235 kcal',
        '100 g 235 kcal',
      ]);
      expect(products.querySelector('.add-food')!.getAttribute('aria-label')).toBe(
        'Add Soft white bread, Millstone · 100 g',
      );
      search('');
      expect(all('.source')).toEqual([]);
    });

    it('credits Open Food Facts, with a link to it and to its licence', () => {
      openFound();
      expect(flow.text('.results app-food-data-credit')).toBe(
        'Contains data from Open Food Facts, available under the Open Database License.',
      );
      expect(links('app-food-data-credit')).toEqual([
        ['Open Food Facts', 'https://world.openfoodfacts.org', '_blank'],
        ['Open Database License', 'https://opendatacommons.org/licenses/odbl/1-0/', '_blank'],
      ]);
    });

    it('asks once the typing has stopped, and for two characters at least', () => {
      open();
      answer();
      search(' b ');
      jasmine.clock().tick(300);
      http.expectNone(({ url }) => url === searchUrl);
      expect(names()).toEqual(['Bread']);
      search('br');
      jasmine.clock().tick(100);
      search(' bread ');
      const req = asked();
      expect(req.request.params.get('q')).toBe('bread');
      req.flush({ recent: [], own: [], products: [] });
    });

    it('shows own foods and recipes at once, and the ones only the API finds with its answer', () => {
      open();
      answer({ own: [bread, oats, rye, soup] });
      // In the middle of a word, which the API doesn't look for
      search('rea');
      const own = [
        ['Recent', ['Bread']],
        ['Your foods', ['Rye bread']],
      ];
      expect(parts()).toEqual(own);
      // Below the ones that are there, which stay where they are
      found({ recent: [oats], own: [soup] });
      expect(parts()).toEqual([
        ['Recent', ['Bread', 'Oats']],
        ['Your foods', ['Rye bread', 'Soup']],
      ]);
      search('read');
      expect(parts()).toEqual([
        ['Recent', ['Bread', 'Oats']],
        ['Your foods', ['Rye bread', 'Soup']],
      ]);
      found();
      expect(parts()).toEqual(own);
    });

    it('leaves an own food where it stands when the API counts it as recent and the app not yet', () => {
      open();
      answer({ own: [bread, oats, rye, soup] });
      search('rye');
      expect(parts()).toEqual([['Your foods', ['Rye bread']]]);
      found({ recent: [rye] });
      expect(parts()).toEqual([['Your foods', ['Rye bread']]]);
    });

    it('drops the answer to a text that has changed since', () => {
      open();
      answer();
      search('bread');
      const old = asked();
      search('soup');
      expect(old.cancelled).toBeTrue();
      found({ products: [fakeProduct('5000000000003', 'Tomato soup')] });
      expect(names()).toEqual(['Soup', 'Tomato soup']);
      search('');
      expect(names()).toEqual(['Oats', 'Bread']);
    });

    it('says when it is searching, and keeps the products it has meanwhile', () => {
      open();
      answer();
      search('bread');
      // The same element all the time, or a screen reader would not read it out
      const status = flow.el('[role="status"]')!;
      const said = () => status.textContent!.trim();
      expect(said()).toBe('Searching…');
      found({ products: [loaf] });
      expect(said()).toBe('2 results');
      search('bread r');
      expect(said()).toBe('Searching…');
      expect(names()).toEqual(['Soft white bread']);
      found({ products: [rolls] });
      expect(names()).toEqual(['Bread rolls']);
      expect(said()).toBe('1 result');
      // Too short for the API, so the products go
      search('b');
      expect(names()).toEqual(['Bread']);
      search('');
      expect(said()).toBe('');
      expect(flow.el('[role="status"]')).toBe(status);
    });

    it('still finds own foods when it fails, and offers to try again', () => {
      open();
      answer();
      search('bread');
      asked().error(new ProgressEvent('offline'));
      fixture.detectChanges();
      expect(names()).toEqual(['Bread']);
      expect(flow.text('.search-failed p')).toBe(loadError({ status: 0 } as never));
      expect(flow.el('.no-foods')).toBeNull();
      const setFocus = jasmine.createSpy('setFocus').and.resolveTo();
      Object.defineProperty(flow.el('ion-searchbar')!, 'setFocus', { value: setFocus });
      flow.click('.search-failed ion-button');
      // Its button is gone, and the focus would be lost with it
      expect(setFocus).toHaveBeenCalledTimes(1);
      found({ products: [loaf] });
      expect(flow.el('.search-failed')).toBeNull();
      expect(names()).toEqual(['Bread', 'Soft white bread']);
    });

    it('leaves a list without a text where it is when a food is added from it', () => {
      open();
      answer();
      const scrollToTop = jasmine.createSpy('scrollToTop').and.resolveTo();
      Object.defineProperty(flow.el('ion-content')!, 'scrollToTop', { value: scrollToTop });
      plus('Bread').click();
      http.expectOne(addUrl).flush(fakeEntry());
      expect(scrollToTop).not.toHaveBeenCalled();
    });

    it('keeps its text and its place when a food is added, and starts at the top for another text', () => {
      open();
      answer();
      const scrollToTop = jasmine.createSpy('scrollToTop').and.resolveTo();
      Object.defineProperty(flow.el('ion-content')!, 'scrollToTop', { value: scrollToTop });
      search('b');
      expect(scrollToTop).toHaveBeenCalledTimes(1);
      plus('Bread').click();
      http.expectOne(addUrl).flush(fakeEntry());
      fixture.detectChanges();
      expect(names()).toEqual(['Bread']);
      expect(plus('Bread').classList).toContain('added');
      expect(scrollToTop).toHaveBeenCalledTimes(1);
    });

    it('looks through everything, and gives way to a list that is tapped', () => {
      open();
      answer();
      search('sou');
      expect(all('.chip').some((el) => el.getAttribute('aria-checked') === 'true')).toBeFalse();
      chip('Frequent').click();
      fixture.detectChanges();
      expect(names()).toEqual(['Bread', 'Oats']);
      expect(flow.el<HTMLIonSearchbarElement>('ion-searchbar')!.value).toBe('');
    });

    it('stops asking when the flow closes', () => {
      open();
      answer();
      search('bread');
      const sent = asked();
      search('breads');
      fixture.destroy();
      jasmine.clock().tick(300);
      expect(http.match(({ url }) => url === searchUrl)).toEqual([]);
      expect(sent.cancelled).toBeTrue();
    });

    it('drops a request that is on its way when the flow closes', () => {
      open();
      answer();
      search('bread');
      const sent = asked();
      fixture.destroy();
      expect(sent.cancelled).toBeTrue();
    });

    it('takes what the API takes: at most 100 characters, and two that are more than one sign', () => {
      open();
      answer();
      expect(flow.el<HTMLIonSearchbarElement>('ion-searchbar')!.maxlength).toBe(100);
      // One character, though JavaScript counts two
      search('🍞');
      jasmine.clock().tick(300);
      expect(http.match(({ url }) => url === searchUrl)).toEqual([]);
      expect(flow.text('.no-foods')).toBe('No food or recipe with that name. Add it with Quick add or New food.');
    });

    it('adds 100 g of a product with one tap, as a copy in the own foods', () => {
      openFound();
      plus('Soft white').click();
      fixture.detectChanges();
      expect(plus('Soft white').disabled).toBeTrue();
      plus('Soft white').click();
      http.expectOne({ method: 'POST', url: copyUrl }).flush(copy);
      const req = http.expectOne({ method: 'POST', url: addUrl });
      expect(req.request.body).toEqual({ date: TODAY, time: '08:05', foodId: 'c1', grams: 100 });
      req.flush(fakeEntry({ id: 'n1', name: copy.name }));
      fixture.detectChanges();
      expect(added()).toBe('1 food added 555 kcal');
      expect(plus('Soft white').classList).toContain('added');
      chip('All foods').click();
      fixture.detectChanges();
      expect(names()).toContain(copy.name);
    });

    it('copies a product only once, also when logging it failed', () => {
      openFound();
      plus('Soft white').click();
      http.expectOne(copyUrl).flush(copy);
      http.expectOne(addUrl).flush({}, SERVER_ERROR);
      fixture.detectChanges();
      expect(error).toHaveBeenCalledOnceWith(saveError({ status: 500 } as never));
      plus('Soft white').click();
      http.expectNone(copyUrl);
      expect(http.expectOne(addUrl).request.body.foodId).toBe('c1');
    });

    it('waits for a copy that is on its way instead of making another', () => {
      openFound();
      plus('Soft white').click();
      (lastPart().querySelector('.row-button') as HTMLElement).click();
      const copied: Food[] = [];
      openWindow.calls.mostRecent().args[1].props.copy().subscribe((food: Food) => copied.push(food));
      http.expectOne(copyUrl).flush(copy);
      expect(copied).toEqual([copy]);
      http.expectOne(addUrl).flush(fakeEntry());
    });

    it('asks again for a copy that failed', () => {
      openFound();
      plus('Soft white').click();
      http.expectOne(copyUrl).flush({}, SERVER_ERROR);
      fixture.detectChanges();
      expect(error).toHaveBeenCalledTimes(1);
      plus('Soft white').click();
      http.expectOne(copyUrl).flush(copy);
      http.expectOne(addUrl).flush(fakeEntry());
    });

    it('opens the amount of a product by its row, and copies it only when it is added there', () => {
      openFound();
      (lastPart().querySelector('.row-button') as HTMLElement).click();
      const [sheet, { label, props }] = openWindow.calls.mostRecent().args;
      expect(sheet).toBe(FoodWindowComponent);
      expect(label).toBe('Soft white bread');
      expect(props).toEqual(jasmine.objectContaining({ date: TODAY, time: '08:05' }));
      expect(props.food).toEqual({ name: 'Soft white bread', per100g: loaf.per100g, servings: [] });
      http.expectNone(copyUrl);
      const copied: Food[] = [];
      props.copy().subscribe((food: Food) => copied.push(food));
      http.expectOne(copyUrl).flush(copy);
      props.copy().subscribe((food: Food) => copied.push(food));
      expect(copied).toEqual([copy, copy]);
    });
  });

  describe('recipes', () => {
    const recipeUrl = '/api/log-entries/recipe';
    const stew = recipeFrom('r1', { name: 'Stew', servings: 3, cookedGrams: 900, of: [[oats, 300], [soup, 600]] });
    const broth = recipeFrom('r2', { name: 'Broth', servings: 1, of: [[soup, 100]] });
    // One serving is more than an entry can hold
    const feast = recipeFrom('r3', { name: 'Feast', servings: 1, of: [[oats, 10_000]] });

    const openRecipes = (...recipes: Recipe[]) => {
      open();
      answer({ recipes });
      chip('Recipes').click();
      fixture.detectChanges();
    };

    it('have a list of their own, each with one serving and its calories', () => {
      openRecipes(broth, stew);
      expect(names()).toEqual(['Broth', 'Stew']);
      expect(usual()).toEqual(['Recipe, 1 serving 370 kcal', 'Recipe, 1 serving 1,110 kcal']);
      chip('All foods').click();
      fixture.detectChanges();
      expect(names()).toEqual(['Bread', 'Oats', 'Soup']);
    });

    it('are found by the search, among the foods', () => {
      open();
      answer({ recipes: [broth, stew] });
      search('br');
      expect(names()).toEqual(['Bread', 'Broth']);
      search('s');
      expect(names()).toEqual(['Oats', 'Soup', 'Stew']);
    });

    it('say when there are none', () => {
      openRecipes();
      expect(flow.text('.no-foods')).toBe('No recipes yet. Make one in Library.');
    });

    it('have a new one at once, before the list has been asked for again', () => {
      const service = TestBed.inject(RecipesService);
      service.load().subscribe();
      http.expectOne('/api/recipes').flush([stew]);
      service.save({ name: 'Broth', servings: 1, cookedGrams: null, ingredients: [] }).subscribe();
      http.expectOne({ method: 'POST', url: '/api/recipes' }).flush(broth);
      open();
      // The rest is answered, the recipes not yet
      http.match(({ url }) => url.startsWith('/api/foods')).forEach((req) => req.flush([]));
      const again = http.expectOne('/api/recipes');
      chip('Recipes').click();
      fixture.detectChanges();
      expect(names()).toEqual(['Broth', 'Stew']);
      again.flush([broth, stew]);
    });

    it('are added by one serving with one tap, and only once while the request runs', () => {
      openRecipes(broth, stew);
      plus('Stew').click();
      fixture.detectChanges();
      expect(plus('Stew').disabled).toBeTrue();
      expect(plus('Broth').disabled).toBeFalse();
      const req = http.expectOne({ method: 'POST', url: recipeUrl });
      expect(req.request.body).toEqual({ date: TODAY, time: '08:05', recipeId: 'r1', servingCount: 1 });
      req.flush(fakeRecipeEntry({ id: 'n1', kcal: 1110 }));
      expect(log.day()!.totals.kcal).toBe(1110);
      fixture.detectChanges();
      expect(added()).toBe('1 food added 1,110 kcal');
    });

    it('open their amount by their row', async () => {
      openRecipes(broth, stew);
      openWindow.and.resolveTo({ role: 'confirm', data: fakeRecipeEntry({ kcal: 1110 }) });
      all('.food-row .row-button')[1].click();
      expect(openWindow).toHaveBeenCalledOnceWith(FoodWindowComponent, {
        label: 'Stew',
        props: { recipe: stew, date: TODAY, time: '08:05' },
      });
      await tick();
      fixture.detectChanges();
      expect(added()).toBe('1 food added 1,110 kcal');
    });

    it('open their amount instead when one serving is too much for an entry', () => {
      openRecipes(feast);
      plus('Feast').click();
      http.expectNone(recipeUrl);
      expect(openWindow).toHaveBeenCalledTimes(1);
    });
  });
});
