import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { FoodLogService } from '../../core/food-log.service';
import { Recipe, RecipesService } from '../../core/recipes.service';
import { saveError } from '../../core/save-error';
import { pageDriver } from '../../shared/page.testing';
import { BottomSheetService } from '../../shared/ui/bottom-sheet.service';
import { NoticeService } from '../../shared/ui/notice.service';
import { recipeFrom } from '../library/recipe.testing';
import { AddFlowComponent, ReturnWithFood } from './add-flow.component';
import { AmountSheetComponent } from './amount-sheet.component';
import { fakeDay, fakeEntry, fakeFood, fakeRecipeEntry, logProviders, NO_CONTENT, putInModal, SERVER_ERROR } from './log.testing';
import { QuickAddSheetComponent } from './quick-add-sheet.component';

describe('AddFlowComponent', () => {
  let fixture: ComponentFixture<AddFlowComponent>;
  let flow: ReturnType<typeof pageDriver>;
  let http: HttpTestingController;
  let log: FoodLogService;
  let dismiss: jasmine.Spy;
  let openSheet: jasmine.Spy;
  let added: jasmine.Spy;
  let error: jasmine.Spy;
  let clear: jasmine.Spy;

  const TODAY = '2026-12-25';
  const bread = fakeFood('f1', 'Bread', [{ name: 'slice', grams: 40 }]);
  const oats = fakeFood('f2', 'Oats');
  const soup = fakeFood('f3', 'Soup');
  const addUrl = '/api/log-entries/food';

  const all = (selector: string) =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(selector));
  const names = () => all('.food-name').map((el) => el.textContent!.trim());
  const plus = (name: string) =>
    all('.add-food').find((el) => el.getAttribute('aria-label')!.startsWith(`Add ${name}`)) as HTMLButtonElement;
  const chip = (label: string) => all('.chip').find((el) => el.textContent!.trim() === label)!;
  const search = (value: string) => {
    flow.el('ion-searchbar')!.dispatchEvent(new CustomEvent('ionInput', { detail: { value } }));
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

  const open = (returning: ReturnWithFood | null = null) => {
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

  /** Opened, answered, and in its modal, to be put on the page */
  const fixtureInPage = () => {
    open();
    answer();
    const modal = (fixture.nativeElement as HTMLElement).closest('ion-modal')!;
    modal.style.display = 'none';
    fixture.componentRef.onDestroy(() => modal.remove());
    return modal;
  };

  beforeEach(() => {
    jasmine.clock().install().mockDate(new Date(2026, 11, 25, 8, 5));
    TestBed.configureTestingModule({ providers: logProviders });
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    http = TestBed.inject(HttpTestingController);
    openSheet = spyOn(TestBed.inject(BottomSheetService), 'open').and.resolveTo({ role: 'cancel' });
    added = spyOn(TestBed.inject(NoticeService), 'added').and.resolveTo();
    error = spyOn(TestBed.inject(NoticeService), 'error').and.resolveTo();
    clear = spyOn(TestBed.inject(NoticeService), 'clear');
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
    expect(all('.food-usual').map((el) => el.textContent!.trim())).toEqual(['100 g · 370 kcal', '1 × slice (40 g) · 148 kcal']);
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
    expect(flow.text('.no-foods')).toBe('No foods match.');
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
    expect(log.day()!.entries.map(({ id }) => id)).toEqual(['n1']);
    expect(log.day()!.totals.kcal).toBe(148);
    expect(added.calls.mostRecent().args[0]).toBe('Bread');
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

  it('shows what was added above its buttons, and nothing over the day once it was closed', () => {
    document.body.append(fixtureInPage());
    clear.calls.reset();
    plus('Oats').click();
    http.expectOne(addUrl).flush(fakeEntry({ id: 'n1' }));
    expect((added.calls.mostRecent().args[2] as HTMLElement).tagName).toBe('ION-FOOTER');

    plus('Bread').click();
    expect(clear).not.toHaveBeenCalled();
    fixture.destroy();
    expect(clear).toHaveBeenCalledTimes(1);
    http.expectOne(addUrl).flush(fakeEntry({ id: 'n2' }));
    expect(added).toHaveBeenCalledTimes(1);
    expect(log.day()!.entries.map(({ id }) => id)).toEqual(['n1', 'n2']);
    http.match(() => true);
  });

  it('takes the notice away for a sheet, whose fields it would cover', () => {
    open();
    answer();
    clear.calls.reset();
    flow.click('.food-row .row-button');
    expect(clear).toHaveBeenCalledTimes(1);
    flow.click('.quick-add');
    expect(clear).toHaveBeenCalledTimes(2);
  });

  it('undoes an add by deleting its entry, which comes back when that fails', () => {
    open();
    answer();
    const add = () => {
      plus('Oats').click();
      http.expectOne(addUrl).flush(fakeEntry({ id: 'n1' }));
      (added.calls.mostRecent().args[1] as () => void)();
      expect(log.day()!.entries).toEqual([]);
      return http.expectOne({ method: 'DELETE', url: '/api/log-entries/n1' });
    };
    add().flush({}, SERVER_ERROR);
    expect(log.day()!.entries.length).toBe(1);
    expect(error).toHaveBeenCalledOnceWith(saveError({ status: 500 } as never));
    add().flush(null, NO_CONTENT);
    expect(log.day()!.entries).toEqual([]);
  });

  it('says so when a food could not be added, and lets it be tried again', () => {
    open();
    answer();
    plus('Oats').click();
    http.expectOne(addUrl).error(new ProgressEvent('offline'));
    fixture.detectChanges();
    expect(error).toHaveBeenCalledOnceWith(saveError({ status: 0 } as never));
    expect(added).not.toHaveBeenCalled();
    expect(plus('Oats').disabled).toBeFalse();
  });

  it('opens the amount of a food by its row, and tells of what was added there', async () => {
    open();
    answer();
    search('bre');
    openSheet.and.resolveTo({ role: 'confirm', data: fakeEntry({ name: 'Bread' }) });
    flow.click('.food-row .row-button');
    expect(openSheet).toHaveBeenCalledOnceWith(AmountSheetComponent, {
      label: 'Bread',
      props: { food: bread, date: TODAY, time: '08:05' },
    });
    await tick();
    expect(added.calls.mostRecent().args[0]).toBe('Bread');
    // Back to the recents for the next food
    expect(names()).toEqual(['Oats', 'Bread']);
  });

  it('opens a quick add for the same day and time', async () => {
    open();
    answer();
    flow.click('.quick-add');
    expect(openSheet).toHaveBeenCalledOnceWith(QuickAddSheetComponent, {
      label: 'Quick add',
      props: { date: TODAY, time: '08:05' },
    });
    await tick();
    expect(added).not.toHaveBeenCalled();
  });

  it('leaves for a new food, and shows it first on coming back, with the time as it was set', () => {
    open();
    answer();
    flow.fill({ time: '07:30' });
    flow.click('.new-food');
    expect(dismiss).toHaveBeenCalledOnceWith('07:30', 'new-food');
    fixture.destroy();
    open({ known: [oats, bread], time: '07:30' });
    http.expectOne('/api/foods').flush([bread, oats, soup]);
    http.expectOne('/api/recipes').flush([]);
    fixture.detectChanges();
    expect(names()).toEqual(['Soup', 'Oats', 'Bread']);
    expect(flow.field('time')!.value).toBe('07:30');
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
      expect(all('.food-usual').map((el) => el.textContent!.trim())).toEqual([
        'Recipe · 1 serving · 370 kcal',
        'Recipe · 1 serving · 1,110 kcal',
      ]);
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
      expect(added.calls.mostRecent().args[0]).toBe('Stew');
    });

    it('open their amount by their row', async () => {
      openRecipes(broth, stew);
      openSheet.and.resolveTo({ role: 'confirm', data: fakeRecipeEntry() });
      all('.food-row .row-button')[1].click();
      expect(openSheet).toHaveBeenCalledOnceWith(AmountSheetComponent, {
        label: 'Stew',
        props: { recipe: stew, date: TODAY, time: '08:05' },
      });
      await tick();
      expect(added.calls.mostRecent().args[0]).toBe('Stew');
    });

    it('open their amount instead when one serving is too much for an entry', () => {
      openRecipes(feast);
      plus('Feast').click();
      http.expectNone(recipeUrl);
      expect(openSheet).toHaveBeenCalledTimes(1);
    });
  });
});
