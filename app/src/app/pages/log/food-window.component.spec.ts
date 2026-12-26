import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { of } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { FoodLogService, LogEntry } from '../../core/food-log.service';
import { GoalsService } from '../../core/goals.service';
import { NUTRIENTS } from '../../core/nutrients';
import { saveError } from '../../core/save-error';
import { pageDriver } from '../../shared/page.testing';
import { recipeFrom } from '../library/recipe.testing';
import { FoodWindowComponent } from './food-window.component';
import {
  NO_CONTENT,
  NO_GOAL,
  fakeDay,
  fakeEntry,
  fakeFood,
  fakeGoal,
  fakeQuickAdd,
  fakeRecipeEntry,
  logProviders,
  putInModal,
} from './log.testing';

describe('FoodWindowComponent', () => {
  let fixture: ComponentFixture<FoodWindowComponent>;
  let view: ReturnType<typeof pageDriver>;
  let http: HttpTestingController;
  let modal: HTMLIonModalElement;
  let dismiss: jasmine.Spy;

  const at = { date: '2026-12-25', time: '08:05' };

  const open = async (props: object) => {
    fixture = TestBed.createComponent(FoodWindowComponent);
    Object.assign(fixture.componentInstance, props);
    ({ modal, dismiss } = putInModal(fixture));
    view = pageDriver(fixture);
    await view.settle();
  };
  const change = (entry: LogEntry) => open({ entry, date: entry.date });

  const all = (selector: string) =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(selector));
  const plain = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim();
  const texts = (selector: string) => all(selector).map(plain);
  const errors = () => texts('.field-error');
  const value = (name: string) => String(view.field(name)?.value ?? '');
  const main = () => view.el<HTMLIonButtonElement>('ion-button.btn-primary')!;
  const send = () => view.click('ion-button.btn-primary');
  const kcal = () => view.text('.summary-kcal .num');
  const macros = () => texts('.summary-macro .grams');
  const shares = () => all('.summary-macro').map((macro) => plain(macro.lastElementChild));
  /** Ionic says so when the field is tapped, and once it is left */
  const focus = (event: 'ionFocus' | 'ionBlur' = 'ionFocus') => {
    view.el('.amount-field')!.dispatchEvent(new CustomEvent(event));
    fixture.detectChanges();
  };
  const chips = () => {
    focus();
    return all('.chip');
  };
  const chooseUnit = (label: string) => {
    chips()
      .find((chip) => plain(chip) === label)!
      .click();
    fixture.detectChanges();
  };
  /** The error a screen reader reads with the field, which Ionic moves into it once loaded */
  const described = (name: string) => {
    const field = view.field(name)!;
    const id = (field.closest('[aria-describedby]') ?? field.querySelector('[aria-describedby]'))!.getAttribute(
      'aria-describedby',
    );
    return view.text(`#${id}`);
  };
  /** The rows of the nutrients: name, value, and share of the target */
  const rows = () =>
    all('app-nutrient-list .line').map((line) => Array.from(line.children, (part) => plain(part)));
  const loadDay = (day = fakeDay(), goal = fakeGoal()) => {
    const log = TestBed.inject(FoodLogService);
    log.show(day.date);
    log.load().subscribe();
    http.expectOne(`/api/days/${day.date}`).flush(day);
    TestBed.inject(GoalsService).load(day.date).subscribe();
    http.expectOne(`/api/goals/${day.date}`).flush(goal);
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: logProviders });
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    clearStoredSession();
  });

  describe('for a food', () => {
    const url = '/api/log-entries/food';
    const bread = fakeFood('f1', 'Bread', [
      { name: 'slice', grams: 40 },
      { name: 'loaf', grams: 800 },
    ]);

    it('starts with the usual amount, and shows exactly what will be stored', async () => {
      await open({ food: bread, ...at });
      expect(view.text('.window-title')).toBe('Bread');
      expect(value('amount')).toBe('1');
      expect(view.text('.unit')).toBe('slice (40 g)');
      view.fill({ amount: '1.5' });
      expect(kcal()).toBe('222');
      expect(macros()).toEqual(['7.8 g', '4.2 g', '36 g']);
      // Of the calories: 7.8 × 4, 4.2 × 9 and 36 × 4 of 222
      expect(shares()).toEqual(['14%', '17%', '65%']);
      send();
      const req = http.expectOne(url);
      expect(req.request.body).toEqual({ ...at, foodId: 'f1', servingId: 'f1-s1', servingCount: 1.5 });
      expect(modal.canDismiss).toBeFalse();
      req.flush(fakeEntry());
      expect(dismiss).toHaveBeenCalledOnceWith(fakeEntry(), 'confirm');
    });

    it('shows the units only while the amount is typed, grams first', async () => {
      await open({ food: bread, ...at });
      expect(all('.chip')).toEqual([]);
      expect(chips().map(plain)).toEqual(['Grams', 'slice (40 g)', 'loaf (800 g)']);
      expect(view.el('.amount-bar')!.classList).toContain('typing');
      focus('ionBlur');
      expect(all('.chip')).toEqual([]);
    });

    it('keeps the weight when the unit changes', async () => {
      await open({ food: bread, ...at });
      view.fill({ amount: '2' });
      chooseUnit('Grams');
      expect(value('amount')).toBe('80');
      expect(view.text('.unit')).toBe('g');
      expect(kcal()).toBe('296');
      view.fill({ amount: '100' });
      chooseUnit('slice (40 g)');
      expect(value('amount')).toBe('2.5');
      chooseUnit('loaf (800 g)');
      expect(value('amount')).toBe('0.13');
      chooseUnit('Grams');
      view.fill({ amount: '80' });
      send();
      const req = http.expectOne(url);
      expect(req.request.body).toEqual({ ...at, foodId: 'f1', grams: 80 });
      req.flush(fakeEntry());
    });

    it('has only grams for a food without servings', async () => {
      await open({ food: fakeFood('f2', 'Oats'), ...at });
      expect(chips()).toEqual([]);
      expect(value('amount')).toBe('100');
    });

    it('cannot be added while the amount is empty, 0 or refused, and then shows no figures', async () => {
      await open({ food: fakeFood('f2', 'Oats'), ...at });
      for (const [amount, reason] of [
        ['', []],
        ['0', ['Enter 0.1 to 10,000.']],
        ['abc', ['Enter a number.']],
        ['1.25', ['Use at most 1 decimal place.']],
        ['10000.1', ['Enter 0.1 to 10,000.']],
      ] as const) {
        view.fill({ amount });
        expect(errors()).toEqual([...reason]);
        if (reason.length) expect(described('amount')).toBe(reason[0]);
        expect(main().disabled).toBeTrue();
        expect(kcal()).toBe('–');
        expect(macros()).toEqual(['–', '–', '–']);
        expect(rows()).toEqual([]);
        send();
        view.submit();
      }
    });

    it('is left for changing the food itself, or without anything', async () => {
      await open({ food: bread, ...at });
      view.click('.edit-item');
      expect(dismiss.calls.mostRecent().args).toEqual([undefined, 'edit']);
      view.click('.close-window');
      expect(dismiss.calls.mostRecent().args).toEqual([undefined, 'cancel']);
    });

    it('logs the copy of a product, which it makes only on adding, and has no Edit for it', async () => {
      const copy = jasmine.createSpy('copy').and.returnValue(of(fakeFood('c1', 'Millstone Rolls')));
      const { per100g, servings } = fakeFood('', 'Rolls');
      await open({ food: { name: 'Rolls', per100g, servings }, copy, ...at });
      expect(view.el('.edit-item')).toBeNull();
      view.fill({ amount: '60' });
      expect(kcal()).toBe('222');
      expect(copy).not.toHaveBeenCalled();
      view.submit();
      expect(copy).toHaveBeenCalledTimes(1);
      const req = http.expectOne(url);
      expect(req.request.body).toEqual({ ...at, foodId: 'c1', grams: 60 });
      req.flush(fakeEntry());
    });
  });

  describe('the nutrients', () => {
    const food = (nutrients?: object) => {
      const oats = fakeFood('f2', 'Oats');
      return { ...oats, per100g: { ...oats.per100g, nutrients } };
    };

    it('follow the amount, in their groups, a 0 included, and against the targets there are', async () => {
      loadDay();
      await open({ food: food({ saltG: 0, ironMg: 4.25, fibreG: 10, vitaminDMcg: 0.01 }), ...at });
      view.fill({ amount: '50' });
      expect(texts('app-nutrient-list .heading-section')).toEqual(['Calories', 'Macros', 'Carbs', 'Vitamins', 'Minerals']);
      expect(rows()).toEqual([
        ['Calories', '185 / 2,400 kcal', '8%'],
        ['Protein', '6.5 / 175 g', '4%'],
        ['Fat', '3.5 / 65 g', '5%'],
        ['Carbs', '30 / 280 g', '11%'],
        ['Fibre', '5 g', 'No target'],
        ['Vitamin D', '<0.01 mcg', 'No target'],
        ['Iron', '2.1 mg', 'No target'],
        ['Salt', '0 g', 'No target'],
      ]);
      expect(all('app-nutrient-list app-target-bar').length).toBe(4);
    });

    it('without a value are only listed once their closed part is tapped', async () => {
      await open({ food: food({ saltG: 0 }), ...at });
      expect(view.text('.no-data-toggle')).toBe(`No data for ${NUTRIENTS.length - 1} nutrients`);
      expect(view.el('.no-data-toggle')!.getAttribute('aria-expanded')).toBe('false');
      expect(texts('.missing')).toEqual([]);
      view.click('.no-data-toggle');
      expect(view.el('.no-data-toggle')!.getAttribute('aria-expanded')).toBe('true');
      expect(texts('.missing').length).toBe(NUTRIENTS.length - 1);
      expect(texts('.missing')).toContain('Iron–');
      expect(texts('.missing')).not.toContain('Salt–');
    });

    it('have no closed part when all have a value', async () => {
      const every = NUTRIENTS.reduce((of, { name }) => ({ ...of, [name]: 1 }), {});
      await open({ food: food(every), ...at });
      expect(view.el('.no-data-toggle')).toBeNull();
      expect(rows().length).toBe(4 + NUTRIENTS.length);
    });

    it('are followed by the values of 100 g, whatever the amount', async () => {
      await open({ food: food(), ...at });
      view.fill({ amount: '10' });
      expect(texts('.reference > div')).toEqual(['370 kcalCalories', '13 gProtein', '7 gFat', '60 gCarbs']);
    });
  });

  describe('the impact on the targets', () => {
    const impact = () => texts('app-impact li .impact-figures');

    it('adds the amount to the day so far', async () => {
      loadDay(fakeDay([fakeEntry()]));
      await open({ food: fakeFood('f2', 'Oats'), ...at });
      expect(impact()).toEqual(['925 / 2,400', '32.5 / 175', '17.5 / 65', '150 / 280']);
      view.fill({ amount: '200' });
      expect(impact()[0]).toBe('1,295 / 2,400');
      const [before, value] = all('app-impact li:first-child .before, app-impact li:first-child .value');
      // The target is at 80% of the bar
      expect(parseFloat(before.style.width)).toBeCloseTo((555 / 2400) * 80, 1);
      expect(parseFloat(value.style.width)).toBeCloseTo((740 / 2400) * 80, 1);
      expect(plain(all('app-impact li .visually-hidden')[0])).toBe(
        'Calories: 1,295 of 2,400 kcal with this food, 740 of it from this food',
      );
    });

    it('stops at the end of the bar, at 125% of a target', async () => {
      loadDay(fakeDay([fakeEntry({ fatG: 60 })]));
      await open({ food: fakeFood('f2', 'Oats'), ...at });
      view.fill({ amount: '1000' });
      const [before, value] = all('app-impact li:nth-child(3) .before, app-impact li:nth-child(3) .value');
      expect(parseFloat(before.style.width) + parseFloat(value.style.width)).toBeCloseTo(100, 1);
    });

    it('counts the day without the entry that is changed', async () => {
      const toast = fakeEntry({ id: 'e2', kcal: 150, proteinG: 5, fatG: 2, carbsG: 28 });
      loadDay(fakeDay([fakeEntry(), toast]));
      await change(toast);
      expect(view.text('app-impact .legend')).toBe('Rest of dayThis food');
      expect(impact()[0]).toBe('705 / 2,400');
      view.fill({ amount: '300' });
      expect(impact()[0]).toBe('855 / 2,400');
    });

    it('is left out without targets, and while they are not known', async () => {
      await open({ food: fakeFood('f2', 'Oats'), ...at });
      expect(view.el('app-impact')).toBeNull();
      loadDay(fakeDay(), NO_GOAL);
      fixture.detectChanges();
      expect(view.el('app-impact')).toBeNull();
    });
  });

  describe('for a recipe', () => {
    const url = '/api/log-entries/recipe';
    const oats = fakeFood('f2', 'Oats');
    const soup = fakeFood('f3', 'Soup');
    // 1,110 kcal, 39 g protein, 21 g fat and 180 g carbs
    const stew = recipeFrom('r1', { name: 'Stew', servings: 7, cookedGrams: 900, of: [[oats, 300]] });

    it('logs servings, and shows exactly what will be stored', async () => {
      await open({ recipe: stew, ...at });
      expect(view.text('.window-title')).toBe('Stew');
      expect(value('amount')).toBe('1');
      expect(view.text('.unit')).toBe('serving');
      expect(macros()).toEqual(['5.6 g', '3 g', '25.7 g']);
      // From the whole recipe: seven times a rounded serving would be 39.2 g and 179.9 g
      view.fill({ amount: '7' });
      expect(view.text('.unit')).toBe('servings');
      expect(kcal()).toBe('1,110');
      expect(macros()).toEqual(['39 g', '21 g', '180 g']);
      view.fill({ amount: '1.25' });
      view.submit();
      const req = http.expectOne(url);
      expect(req.request.body).toEqual({ ...at, recipeId: 'r1', servingCount: 1.25 });
      req.flush(fakeRecipeEntry());
      expect(dismiss).toHaveBeenCalledOnceWith(fakeRecipeEntry(), 'confirm');
    });

    it('logs a cooked weight, and takes the weight along to it', async () => {
      await open({ recipe: stew, ...at });
      view.fill({ amount: '3.5' });
      expect(chips().map(plain)).toEqual(['Grams', 'Servings']);
      chooseUnit('Grams');
      expect(value('amount')).toBe('450');
      view.fill({ amount: '250.5' });
      expect(kcal()).toBe('309');
      expect(macros()).toEqual(['10.9 g', '5.8 g', '50.1 g']);
      send();
      const req = http.expectOne(url);
      expect(req.request.body).toEqual({ ...at, recipeId: 'r1', grams: 250.5 });
      req.flush(fakeRecipeEntry());
    });

    it('has only servings, and no values of 100 g, for one that was never weighed', async () => {
      await open({ recipe: { ...stew, cookedGrams: null, per100g: null }, ...at });
      expect(chips()).toEqual([]);
      expect(texts('ion-content > .heading-section')).toEqual(['Ingredients', 'Per serving']);
      view.fill({ amount: '0.5' });
      send();
      const req = http.expectOne(url);
      expect(req.request.body).toEqual({ ...at, recipeId: 'r1', servingCount: 0.5 });
      req.flush(fakeRecipeEntry());
    });

    it('lists its ingredients, as much of each as the amount has', async () => {
      const both = recipeFrom('r2', { name: 'Both', servings: 2, of: [[oats, 300], [soup, 50]] });
      await open({ recipe: both, ...at });
      expect(texts('.ingredients li')).toEqual(['Oats 150 g 555 kcal', 'Soup 25 g 93 kcal']);
      view.fill({ amount: '2' });
      expect(texts('.ingredients li')).toEqual(['Oats 300 g 1,110 kcal', 'Soup 50 g 185 kcal']);
    });

    it('says "at least" of a sum that lacks the value of an ingredient', async () => {
      const totals = { ...stew.totals, nutrients: { ironMg: 14, saltG: 7 } };
      await open({ recipe: { ...stew, totals, incompleteNutrients: ['ironMg'] }, ...at });
      expect(rows().slice(-2)).toEqual([
        ['Iron', 'at least 2 mg', 'No target'],
        ['Salt', '1 g', 'No target'],
      ]);
    });

    it('refuses more than one entry can hold, with the reason', async () => {
      const rich = { ...oats, per100g: { kcal: 600, proteinG: 30, fatG: 40, carbsG: 30 } };
      const feast = recipeFrom('r2', { name: 'Feast', servings: 1, cookedGrams: 9000, of: [[rich, 1600]] });
      await open({ recipe: feast, ...at });
      expect(errors()).toEqual([]);
      view.fill({ amount: '1.1' });
      expect(errors()).toEqual(['One entry is at most 10,000 kcal.']);
      expect(main().disabled).toBeTrue();
      view.submit();
      view.fill({ amount: '2' });
      expect(errors()).toEqual(['One entry is at most 10,000 g.']);
    });
  });

  describe('for a quick add', () => {
    const url = '/api/log-entries/quick-add';

    it('needs only calories, and more than 0', async () => {
      await open(at);
      expect(view.text('.window-title')).toBe('Quick add');
      expect(view.text('.unit')).toBe('kcal');
      expect(view.el('app-nutrient-list')).toBeNull();
      expect(main().disabled).toBeTrue();
      view.fill({ kcal: '0' });
      expect(main().disabled).toBeTrue();
      view.fill({ kcal: '350' });
      expect(kcal()).toBe('350');
      expect(macros()).toEqual(['–', '–', '–']);
      expect(main().disabled).toBeFalse();
      send();
      const req = http.expectOne(url);
      expect(req.request.body).toEqual({ ...at, name: null, kcal: 350, proteinG: null, fatG: null, carbsG: null });
      req.flush(fakeQuickAdd());
      expect(dismiss).toHaveBeenCalledOnceWith(fakeQuickAdd(), 'confirm');
    });

    it('refuses what the API would, with the reason under each field', async () => {
      await open(at);
      view.fill({ name: 'x'.repeat(101), kcal: '10001', proteinG: '1,000', fatG: '1000.1', carbsG: 'a' });
      expect(errors()).toEqual([
        'Use at most 100 characters.',
        'Use at most 1 decimal place.',
        'Enter 0 to 1,000.',
        'Enter a number.',
        'Enter 0 to 10,000.',
      ]);
      expect(main().disabled).toBeTrue();
      expect(described('fatG')).toBe('Enter 0 to 1,000.');
    });

    it('keeps what was typed when saving failed', async () => {
      await open(at);
      view.fill({ kcal: '350', name: 'Lunch out' });
      send();
      http.expectOne(url).error(new ProgressEvent('offline'));
      fixture.detectChanges();
      expect(errors()).toEqual([saveError({ status: 0 } as never)]);
      expect(value('name')).toBe('Lunch out');
      expect(modal.canDismiss).toBeTrue();
    });
  });

  describe('for a logged entry', () => {
    const sent = (id = 'e1') => http.expectOne({ method: 'PATCH', url: `/api/log-entries/${id}` });

    it('changes the grams of a food, shows its new values and closes once saved', async () => {
      await change(fakeEntry({ nutrients: { saltG: 0.3 } }));
      expect(view.text('.window-title')).toBe('Oats');
      expect(view.el('.edit-item')).toBeNull();
      expect(plain(main())).toBe('Save');
      expect(value('amount')).toBe('150');
      expect(value('time')).toBe('08:10');
      expect(kcal()).toBe('555');
      view.fill({ amount: '300' });
      expect(kcal()).toBe('1,110');
      expect(macros()).toEqual(['39 g', '21 g', '180 g']);
      expect(rows().pop()).toEqual(['Salt', '0.6 g', 'No target']);
      send();
      const req = sent();
      expect(req.request.body).toEqual({ grams: 300 });
      req.flush(fakeEntry({ grams: 300 }));
      expect(dismiss).toHaveBeenCalledOnceWith(fakeEntry({ grams: 300 }), 'confirm');
    });

    it('sends only what changed, and nothing when nothing did', async () => {
      await change(fakeEntry());
      view.fill({ amount: '150.0' });
      send();
      expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'cancel');
      view.fill({ time: '09:45' });
      send();
      const req = sent();
      expect(req.request.body).toEqual({ time: '09:45' });
      req.flush(fakeEntry({ time: '09:45' }));
    });

    it('needs a time', async () => {
      await change(fakeEntry());
      view.fill({ time: '' });
      expect(errors()).toEqual(['Enter a time.']);
      expect(described('time')).toBe('Enter a time.');
      send();
      expect(dismiss).not.toHaveBeenCalled();
    });

    it('changes the count of a food logged by servings', async () => {
      await change(fakeEntry({ grams: 60, serving: { name: 'slice', grams: 30, count: 2 }, kcal: 150 }));
      expect(chips()).toEqual([]);
      expect(view.text('.unit')).toBe('slice (30 g)');
      expect(value('amount')).toBe('2');
      view.fill({ amount: '0,5' });
      expect(kcal()).toBe('38');
      send();
      const req = sent();
      expect(req.request.body).toEqual({ servingCount: 0.5 });
      req.flush(fakeEntry());
    });

    it('changes a recipe by servings, and only by servings without a cooked weight', async () => {
      await change(fakeRecipeEntry());
      expect(chips()).toEqual([]);
      view.fill({ amount: '3' });
      expect(kcal()).toBe('1,110');
      send();
      const req = sent('r1');
      expect(req.request.body).toEqual({ servingCount: 3 });
      req.flush(fakeRecipeEntry());
    });

    it('changes a recipe with a cooked weight from servings to grams', async () => {
      await change(fakeRecipeEntry({ grams: 375, recipe: { servings: 4, cookedGrams: 1000, servingCount: 1.5 } }));
      expect(value('amount')).toBe('1.5');
      chooseUnit('Grams');
      expect(value('amount')).toBe('375');
      chooseUnit('Servings');
      expect(value('amount')).toBe('1.5');
      chooseUnit('Grams');
      view.fill({ amount: '750' });
      expect(kcal()).toBe('1,110');
      send();
      const req = sent('r1');
      expect(req.request.body).toEqual({ grams: 750 });
      req.flush(fakeRecipeEntry());
    });

    it('changes all of a quick add', async () => {
      await change(fakeQuickAdd({ proteinG: null }));
      expect(view.text('.window-title')).toBe('Lunch out');
      expect(['name', 'kcal', 'proteinG', 'fatG', 'carbsG'].map(value)).toEqual(['Lunch out', '555', '', '10.5', '90']);
      view.fill({ name: '  ', kcal: '600', proteinG: '30', fatG: '' });
      send();
      const req = sent('q1');
      expect(req.request.body).toEqual({ quickAdd: { name: null, kcal: 600, proteinG: 30, fatG: null, carbsG: 90 } });
      req.flush(fakeQuickAdd());
    });

    it('takes no 0 calories for a quick add, but leaves one that has them as it is', async () => {
      await change(fakeQuickAdd());
      view.fill({ kcal: '0' });
      expect(main().disabled).toBeTrue();
      await change(fakeQuickAdd({ kcal: 0 }));
      view.fill({ name: 'Tea' });
      expect(main().disabled).toBeFalse();
    });

    it('refuses servings that weigh more than an entry can', async () => {
      await change(fakeEntry({ grams: 600, serving: { name: 'pack', grams: 600, count: 1 } }));
      view.fill({ amount: '16.67' });
      expect(errors()).toEqual(['One entry is at most 10,000 g.']);
      view.fill({ amount: '16.66' });
      expect(errors()).toEqual([]);
    });

    it('refuses more of a recipe than an entry can hold', async () => {
      await change(fakeRecipeEntry({ kcal: 700, carbsG: 90, recipe: { servings: 4, cookedGrams: null, servingCount: 1 } }));
      view.fill({ amount: '11.2' });
      expect(errors()).toEqual(['One entry has at most 1,000 g of protein, fat or carbs.']);
      view.fill({ amount: '14.3' });
      expect(errors()).toEqual(['One entry is at most 10,000 kcal.']);
      send();
      view.fill({ amount: '11' });
      expect(errors()).toEqual([]);
    });

    it('keeps what was typed when saving failed, and can be closed again', async () => {
      await change(fakeEntry());
      view.fill({ amount: '200' });
      send();
      send();
      sent().error(new ProgressEvent('offline'));
      fixture.detectChanges();
      expect(errors()).toEqual([saveError({ status: 0 } as never)]);
      expect(value('amount')).toBe('200');
      expect(modal.canDismiss).toBeTrue();
      expect(dismiss).not.toHaveBeenCalled();
    });

    it('hands Delete to the page', async () => {
      await change(fakeEntry());
      view.click('.delete-entry');
      expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'delete');
    });
  });

  it('closes when another user signs in', async () => {
    await change(fakeEntry());
    TestBed.inject(AuthService).setSession(fakeToken({ id: 'u2' }), 'r2');
    fixture.detectChanges();
    expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'cancel');
  });

  it('closes when the user signs out', async () => {
    await change(fakeEntry());
    const auth = TestBed.inject(AuthService);
    spyOn(auth as unknown as { openLogin: () => void }, 'openLogin');
    auth.logout();
    http.expectOne('/api/auth/logout').flush(null, NO_CONTENT);
    await Promise.resolve();
    fixture.detectChanges();
    expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'cancel');
  });
});
