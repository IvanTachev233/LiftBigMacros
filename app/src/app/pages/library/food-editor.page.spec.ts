import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { IonRouterOutlet, NavController } from '@ionic/angular';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { Food, FoodsService, SaveFood } from '../../core/foods.service';
import { pageDriver } from '../../shared/page.testing';
import { UndoToastService } from '../../shared/ui/undo-toast.service';
import { FoodEditorPage } from './food-editor.page';
import { BAR, OATS, foodFrom } from './food.testing';

describe('FoodEditorPage', () => {
  let http: HttpTestingController;
  let auth: AuthService;
  let outlet: jasmine.SpyObj<IonRouterOutlet>;
  let navigateBack: jasmine.Spy;
  let navigateRoot: jasmine.Spy;
  const route = { snapshot: { paramMap: convertToParamMap({}) } };
  const url = '/api/foods';

  beforeEach(() => {
    outlet = jasmine.createSpyObj<IonRouterOutlet>('IonRouterOutlet', ['canGoBack', 'pop']);
    outlet.canGoBack.and.returnValue(true);
    outlet.pop.and.resolveTo(true);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: IonRouterOutlet, useValue: outlet },
        { provide: ActivatedRoute, useValue: route },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
    auth.setSession(fakeToken(), 'r1');
    navigateBack = spyOn(TestBed.inject(NavController), 'navigateBack').and.resolveTo(true);
    navigateRoot = spyOn(TestBed.inject(NavController), 'navigateRoot').and.resolveTo(true);
  });

  afterEach(() => {
    http.verify();
    clearStoredSession();
  });

  async function create(id?: string) {
    route.snapshot.paramMap = convertToParamMap(id ? { id } : {});
    const fixture = TestBed.createComponent(FoodEditorPage);
    const page = pageDriver(fixture);
    await page.settle();
    const all = (selector: string) =>
      Array.from<HTMLElement>((fixture.nativeElement as HTMLElement).querySelectorAll(selector));
    // Ionic, when an earlier spec has loaded it, moves the attribute to the input inside
    const nameOf = (input: HTMLIonInputElement) =>
      input.getAttribute('aria-label') ?? input.querySelector('[aria-label]')?.getAttribute('aria-label');
    const focused: string[] = [];
    const watchFocus = () => {
      for (const input of page.inputs()) {
        const setFocus = async () => void focused.push(input.getAttribute('name')!);
        Object.defineProperty(input, 'setFocus', { value: setFocus, configurable: true });
      }
    };
    return {
      ...page,
      fixture,
      focused,
      /** The value of every field, by its label, in the order on the page */
      fields: () => page.inputs().map((input) => [input.label ?? nameOf(input), input.value]),
      more: async () => {
        page.click('.more-nutrients');
        await page.settle();
      },
      errors: () => all('.field-error').map((el) => el.textContent?.trim()),
      groups: () => all('[role="group"]').map((el) => el.getAttribute('aria-label')),
      per: async (value: string) => {
        page.el('ion-segment')!.dispatchEvent(new CustomEvent('ionChange', { detail: { value } }));
        await page.settle();
      },
      enter: (name: string) => {
        page.field(name)!.dispatchEvent(new CustomEvent('ionFocus', { bubbles: true }));
        fixture.detectChanges();
      },
      leave: (name: string) => {
        page.field(name)!.dispatchEvent(new CustomEvent('ionBlur', { bubbles: true }));
        fixture.detectChanges();
      },
      watchFocus,
      add: async (name: string, grams: string) => {
        page.click('.add-serving');
        watchFocus();
        await page.settle();
        const [nameField, gramsField] = page.inputs().slice(-2);
        for (const [field, value] of [[nameField, name], [gramsField, grams]] as const) {
          field.value = value;
          field.dispatchEvent(new CustomEvent('ionInput', { detail: { value } }));
        }
        fixture.detectChanges();
      },
      save: () => {
        watchFocus();
        page.click('ion-footer .btn-primary');
      },
      locked: () =>
        page.el('form')!.hasAttribute('inert') && page.el<HTMLIonButtonElement>('ion-footer .btn-primary')!.disabled,
      sent: (method: string) => http.expectOne((req) => req.method === method),
    };
  }

  const load = (...foods: Food[]) => {
    TestBed.inject(FoodsService).load().subscribe();
    http.expectOne(url).flush(foods);
  };
  const edit = (food: SaveFood) => {
    load(foodFrom('1', food));
    return create('1');
  };
  const WITH_NUTRIENTS: SaveFood = {
    ...OATS,
    nutrition: { ...OATS.nutrition, nutrients: { fibreG: 9.125, sugarsG: 0, ironMg: 4.7 } },
  };
  const values = { kcal: '370', proteinG: '13', fatG: '7', carbsG: '60' };

  describe('a new food', () => {
    it('per 100 g: sends what was typed and goes back to where it was opened', async () => {
      const page = await create();
      expect(page.text('ion-title')).toBe('New food');
      expect(page.fields()).toEqual([
        ['Name', ''],
        ['Calories (kcal)', ''],
        ['Protein (g)', ''],
        ['Fat (g)', ''],
        ['Carbs (g)', ''],
      ]);
      page.fill({ name: ' Oats ', ...values, proteinG: '13,5' });
      await page.add('Bowl', '45.5');
      page.save();
      const req = page.sent('POST');
      expect(req.request.url).toBe(url);
      expect(req.request.body).toEqual({
        name: 'Oats',
        nutrition: { grams: 100, kcal: 370, proteinG: 13.5, fatG: 7, carbsG: 60 },
        servings: [{ name: 'Bowl', grams: 45.5 }],
      });
      expect(outlet.pop).not.toHaveBeenCalled();
      req.flush(foodFrom('9', OATS));
      expect(outlet.pop).toHaveBeenCalledTimes(1);
      expect(navigateBack).not.toHaveBeenCalled();
    });

    it('per serving: starts with a serving of 100 g, and sends the values with its weight', async () => {
      const page = await create();
      await page.per('serving');
      expect(page.fields()).toEqual([
        ['Name', ''],
        ['Weight of one serving in grams', '100'],
        ['Calories (kcal)', ''],
        ['Protein (g)', ''],
        ['Fat (g)', ''],
        ['Carbs (g)', ''],
        ['Name', 'Serving'],
        ['Weight (g)', '100'],
      ]);
      page.fill({ name: 'Bar', 'serving-name-0': 'Bar', 'serving-grams-0': '30' });
      page.fill({ kcal: '113', proteinG: '9.3', fatG: '0', carbsG: '12.1' });
      await page.settle();
      expect(page.fields().slice(-2)).toEqual([['Name', 'Bar'], ['Weight (g)', '30']]);
      await page.add('Box', '180');
      page.save();
      const req = page.sent('POST');
      expect(req.request.body).toEqual(BAR);
      req.flush(foodFrom('9', BAR));
    });

    it('per serving without a serving in the list: only the weight counts', async () => {
      const page = await create();
      await page.per('serving');
      page.fill({ name: 'Bar', 'serving-grams-0': '30', kcal: '113', proteinG: '9', fatG: '0', carbsG: '12' });
      page.click('.remove-serving');
      await page.settle();
      page.save();
      const req = page.sent('POST');
      expect(req.request.body).toEqual({
        name: 'Bar',
        nutrition: { grams: 30, kcal: 113, proteinG: 9, fatG: 0, carbsG: 12 },
        servings: [],
      });
      req.flush(foodFrom('9', BAR));
    });

    it('can be saved once it has a name and calories', async () => {
      const page = await create();
      const off = () => page.el<HTMLIonButtonElement>('ion-footer .btn-primary')!.disabled;
      expect(off()).toBeTrue();
      page.fill({ name: 'Oats' });
      expect(off()).toBeTrue();
      page.fill({ kcal: '370' });
      expect(off()).toBeFalse();
      page.fill({ name: ' ' });
      expect(off()).toBeTrue();
      expect(page.el('.delete-item')).toBeNull();
    });

    it('goes to Library when it was opened by its address', async () => {
      outlet.canGoBack.and.returnValue(false);
      const page = await create();
      page.fill({ name: 'Oats', ...values });
      page.submit();
      page.sent('POST').flush(foodFrom('9', OATS));
      expect(outlet.pop).not.toHaveBeenCalled();
      expect(navigateBack).toHaveBeenCalledOnceWith('/library');
    });
  });

  describe('editing', () => {
    const [kcal, proteinG, fatG, carbsG] = [
      ['Calories (kcal)', '113'],
      ['Protein (g)', '9.3'],
      ['Fat (g)', '0'],
      ['Carbs (g)', '12.1'],
    ];

    it('opens a food per 100 g as it was typed', async () => {
      const page = await edit(OATS);
      expect(page.text('ion-title')).toBe('Edit food');
      expect(page.el<HTMLIonSegmentElement>('ion-segment')!.value).toBe('100g');
      expect(page.text('#servings-heading')).toBe('Servings');
      expect(page.fields()).toEqual([
        ['Name', 'Oats'],
        ['Calories (kcal)', '370'],
        ['Protein (g)', '13'],
        ['Fat (g)', '7'],
        ['Carbs (g)', '60'],
        ['Name', 'Bowl'],
        ['Weight (g)', '45.5'],
      ]);
    });

    it('opens a food per serving with the serving it was typed for', async () => {
      const page = await edit(BAR);
      expect(page.el<HTMLIonSegmentElement>('ion-segment')!.value).toBe('serving');
      expect(page.fields()).toEqual([
        ['Name', 'Bar'],
        ['Weight of one serving in grams', '30'],
        kcal,
        proteinG,
        fatG,
        carbsG,
        ['Name', 'Bar'],
        ['Weight (g)', '30'],
        ['Name', 'Box'],
        ['Weight (g)', '180'],
      ]);
    });

    it('has the weight alone when no serving has it', async () => {
      const page = await edit({ ...BAR, servings: [{ name: 'Box', grams: 180 }] });
      expect(page.fields()[1]).toEqual(['Weight of one serving in grams', '30']);
      expect(page.groups()).toEqual(['Box']);
    });

    for (const [name, food] of [
      ['per 100 g', OATS],
      ['per serving', BAR],
      ['whose serving is not the first', { ...BAR, servings: [...BAR.servings].reverse() }],
      ['whose weight has no serving', { ...BAR, servings: [{ name: 'Box', grams: 180 }] }],
      ['with nutrients, a 0 among them', WITH_NUTRIENTS],
      ['at the margin for label rounding', { ...BAR, nutrition: { grams: 4.6, kcal: 51, proteinG: 5.1, fatG: 0, carbsG: 0 } }],
    ] as const) {
      it(`sends the same food when nothing was changed: ${name}`, async () => {
        const page = await edit(food as SaveFood);
        page.save();
        const req = page.sent('PUT');
        expect(req.request.url).toBe(`${url}/1`);
        expect(req.request.body).toEqual(food);
        req.flush(foodFrom('1', food as SaveFood));
        expect(outlet.pop).toHaveBeenCalledTimes(1);
      });
    }

    it('loads the foods first when they are not there yet', async () => {
      const page = await create('1');
      expect(page.el('ion-spinner')).toBeTruthy();
      expect(page.el('ion-footer')).toBeNull();
      http.expectOne(url).flush([foodFrom('1', OATS)]);
      await page.settle();
      expect(page.field('name')?.value).toBe('Oats');
      expect(page.el('ion-spinner')).toBeNull();
    });

    it('says why the foods could not be loaded, and tries again', async () => {
      const page = await create('1');
      http.expectOne(url).error(new ProgressEvent('offline'));
      await page.settle();
      expect(page.text('[role="alert"]')).toContain("This couldn't be loaded.");
      page.click('.try-again');
      http.expectOne(url).flush([foodFrom('1', OATS)]);
      await page.settle();
      expect(page.field('name')?.value).toBe('Oats');
    });

    it('says that a food no longer exists, once it has asked for the latest foods', async () => {
      load(foodFrom('1', OATS));
      const page = await create('gone');
      http.expectOne(url).flush([foodFrom('1', OATS)]);
      await page.settle();
      expect(page.text('[role="alert"]')).toBe('This food no longer exists.');
      expect(page.el('form')).toBeNull();
      expect(page.el('ion-footer')).toBeNull();
    });

    it('keeps what is being typed when the foods are loaded again', async () => {
      const page = await edit(OATS);
      page.fill({ name: 'Porridge' });
      load(foodFrom('1', OATS));
      await page.settle();
      expect(page.field('name')?.value).toBe('Porridge');
    });
  });

  describe('changing what the values are for', () => {
    const amounts = (page: Awaited<ReturnType<typeof create>>) =>
      ['kcal', 'proteinG', 'fatG', 'carbsG'].map((name) => page.field(name)!.value);

    it('works them out for 100 g, and gives back what was typed', async () => {
      const page = await edit(BAR);
      const before = page.fields();
      await page.per('100g');
      expect(amounts(page)).toEqual(['376.7', '31', '0', '40.3']);
      expect(page.groups()).toEqual(['Bar', 'Box']);
      await page.per('serving');
      expect(page.fields()).toEqual(before);
    });

    it('works them out for the first serving, the nutrients too', async () => {
      const page = await edit({ ...WITH_NUTRIENTS, servings: [{ name: 'Spoon', grams: 10 }] });
      await page.more();
      await page.per('serving');
      expect(amounts(page)).toEqual(['37', '1.3', '0.7', '6']);
      expect(['fibreG', 'sugarsG', 'ironMg', 'starchG'].map((name) => page.field(`nutrient-${name}`)!.value)).toEqual([
        '0.913',
        '0',
        '0.47',
        '',
      ]);
      await page.per('100g');
      expect(page.field('nutrient-fibreG')!.value).toBe('9.125');
    });

    it('works out again what was changed in between', async () => {
      const page = await edit(BAR);
      await page.per('100g');
      page.fill({ kcal: '400' });
      await page.per('serving');
      expect(amounts(page)).toEqual(['120', '9.3', '0', '12.1']);
    });

    it('takes the weight as it is by then', async () => {
      const page = await edit(BAR);
      await page.per('100g');
      page.fill({ 'serving-grams-0': '50' });
      await page.per('serving');
      expect(amounts(page)).toEqual(['188.4', '15.5', '0', '20.2']);
    });

    it('goes back to the serving they were for when it is not the first', async () => {
      const page = await edit({ ...BAR, servings: [...BAR.servings].reverse() });
      const before = page.fields();
      await page.per('100g');
      await page.per('serving');
      expect(page.fields()).toEqual(before);
    });

    it('takes the first serving when the one they were for was removed', async () => {
      const page = await edit(BAR);
      await page.per('100g');
      page.click('.remove-serving');
      await page.settle();
      await page.per('serving');
      expect(page.fields()[1]).toEqual(['Weight of one serving in grams', '180']);
      expect(amounts(page)[0]).toBe('678.1');
    });

    it('leaves what is no number, and takes a refused weight for 100 g', async () => {
      const page = await create();
      page.fill({ kcal: 'many', proteinG: '10' });
      await page.per('serving');
      page.fill({ 'serving-grams-0': '' });
      await page.per('100g');
      expect(amounts(page)).toEqual(['many', '10', '', '']);
      // Its weight was changed, so it stays
      expect(page.groups()).toEqual(['Serving']);
    });

    it('takes away the serving that it made itself, but not one the food had', async () => {
      const page = await create();
      await page.per('serving');
      expect(page.groups()).toEqual(['Serving']);
      await page.per('100g');
      expect(page.groups()).toEqual([]);
      const other = await edit({ ...OATS, servings: [{ name: 'Serving', grams: 100 }] });
      await other.per('serving');
      await other.per('100g');
      expect(other.groups()).toEqual(['Serving']);
    });
  });

  describe('the nutrients', () => {
    it('are closed at first, with how many are filled in', async () => {
      const page = await edit(WITH_NUTRIENTS);
      expect(page.text('.more-nutrients')).toBe('More nutrients (optional) 3 filled in');
      expect(page.el('.more-nutrients')!.getAttribute('aria-expanded')).toBe('false');
      expect(page.field('nutrient-fibreG')).toBeNull();
      await page.more();
      expect(page.el('.more-nutrients')!.getAttribute('aria-expanded')).toBe('true');
      expect(page.field('nutrient-fibreG')!.value).toBe('9.125');
      expect(page.field('nutrient-starchG')!.value).toBe('');
      const headings = Array.from((page.fixture.nativeElement as HTMLElement).querySelectorAll('#nutrients h3'));
      expect(headings.map((el) => el.textContent)).toEqual(['Carbs', 'Fats', 'Vitamins', 'Minerals', 'Amino acids', 'Other']);
      const empty = await create();
      expect(empty.text('.more-nutrients')).toBe('More nutrients (optional)');
    });

    it('are sent when they have a value, 0 included; an empty one is unknown', async () => {
      const page = await edit(WITH_NUTRIENTS);
      await page.more();
      page.fill({ 'nutrient-fibreG': '', 'nutrient-saltG': '0', 'nutrient-vitaminDMcg': '1,25' });
      page.save();
      const req = page.sent('PUT');
      expect(req.request.body.nutrition.nutrients).toEqual({ sugarsG: 0, vitaminDMcg: 1.25, ironMg: 4.7, saltG: 0 });
      req.flush(foodFrom('1', OATS));
    });

    for (const [name, value, message] of [
      ['fibreG', 'a', 'Enter a number, such as 12.5.'],
      ['fibreG', '1.2345', 'Use at most three decimal places, and nothing between thousands.'],
      ['fibreG', '100.6', 'The most for 100 g is 100.5 g.'],
      ['ironMg', '100501', 'The most for 100 g is 100500 mg.'],
      ['saturatedFatG', '7.6', "It can't be more than the fat, 7 g."],
      ['starchG', '60.6', "It can't be more than the carbs, 60 g."],
      ['leucineG', '13.6', "It can't be more than the protein, 13 g."],
      ['addedSugarsG', '1.6', "It can't be more than the sugars, 1 g."],
    ] as const) {
      it(`refuses ${value} for ${name}, and opens to show it: ${message}`, async () => {
        const page = await edit({ ...OATS, nutrition: { ...OATS.nutrition, nutrients: { sugarsG: 1 } } });
        await page.more();
        page.fill({ [`nutrient-${name}`]: value });
        await page.more();
        page.save();
        expect(page.errors()).toEqual([message]);
        expect(page.el('.more-nutrients')!.getAttribute('aria-expanded')).toBe('true');
      });
    }

    it('may be over by what a label rounds, and are part of an unknown amount without a limit', async () => {
      const page = await edit(OATS);
      await page.more();
      page.fill({ 'nutrient-saturatedFatG': '7.5', 'nutrient-addedSugarsG': '40', 'nutrient-cholesterolMg': '300' });
      page.save();
      expect(page.errors()).toEqual([]);
      page.sent('PUT').flush(foodFrom('1', OATS));
    });
  });

  describe('the limits', () => {
    const number = 'Enter a number, such as 12.5.';
    const decimals = 'Use at most one decimal place, and nothing between thousands.';

    for (const [name, value, message] of [
      ['name', ' ', 'Enter a name.'],
      ['name', 'x'.repeat(101), 'Use at most 100 characters.'],
      ['serving-name-0', 'x'.repeat(51), 'Use at most 50 characters.'],
      ['serving-grams-0', '', 'Enter the weight.'],
      ['serving-grams-0', 'ten', number],
      ['serving-grams-0', '1,000', decimals],
      ['serving-grams-0', '0', 'Use at least 0.1 g.'],
      ['serving-grams-0', '5000.1', 'Use at most 5000 g.'],
      ['kcal', '', 'Enter the calories.'],
      ['kcal', '-1', number],
      ['kcal', '12.55', decimals],
      ['kcal', '51.1', 'The most for 4.6 g is 51 kcal.'],
      ['proteinG', '', 'Enter the protein, or 0.'],
      ['proteinG', '5.2', 'The most for 4.6 g is 5.1 g.'],
      ['fatG', '', 'Enter the fat, or 0.'],
      ['fatG', '5.2', 'The most for 4.6 g is 5.1 g.'],
      ['carbsG', '', 'Enter the carbs, or 0.'],
      ['carbsG', '5.2', 'The most for 4.6 g is 5.1 g.'],
    ] as const) {
      it(`refuses "${value.slice(0, 12)}" for ${name}: ${message}`, async () => {
        const page = await create();
        await page.per('serving');
        page.fill({ name: 'Protein', 'serving-grams-0': '4.6', kcal: '51', proteinG: '5.1', fatG: '5.1', carbsG: '5.1' });
        page.fill({ [name]: value });
        expect(page.errors()).toEqual([]);
        page.watchFocus();
        // Enter, as the button is off without a name or calories
        page.submit();
        // A weight that is refused says nothing about the values
        expect(page.errors()).toEqual([message]);
        expect(page.focused).toEqual([name]);
        // Ionic, when an earlier spec has loaded it, moves the attribute to the input inside
        const field = page.field(name)!;
        const described = field.closest('[aria-describedby]') ?? field.querySelector('[aria-describedby]');
        expect(described?.getAttribute('aria-describedby')).toBe(page.el('.field-error')!.id);
      });
    }

    it('accepts names of exactly the most characters', async () => {
      const page = await create();
      await page.per('serving');
      page.fill({ name: 'x'.repeat(100), 'serving-name-0': 'y'.repeat(50), 'serving-grams-0': '100', ...values });
      page.save();
      expect(page.errors()).toEqual([]);
      page.sent('POST').flush(foodFrom('9', OATS));
    });

    it('checks the values against the weight only once it was typed', async () => {
      const page = await create();
      await page.per('serving');
      page.fill({ kcal: '113' });
      page.leave('kcal');
      page.enter('serving-grams-0');
      page.fill({ 'serving-grams-0': '3' });
      expect(page.errors()).toEqual([]);
      page.leave('serving-grams-0');
      expect(page.errors()).toEqual(['The most for 3 g is 35 kcal.']);
    });

    it('names the most for 100 g too', async () => {
      const page = await create();
      page.fill({ name: 'Oil', kcal: '1005.1', proteinG: '100.5', fatG: '100.6', carbsG: '0' });
      page.save();
      expect(page.errors()).toEqual(['The most for 100 g is 1005 kcal.', 'The most for 100 g is 100.5 g.']);
    });

    it('says what is wrong with a field once it was left, and stops when it is right', async () => {
      const page = await create();
      page.leave('kcal');
      expect(page.errors()).toEqual(['Enter the calories.']);
      page.fill({ kcal: '370' });
      expect(page.errors()).toEqual([]);
    });

    it('with several wrong fields, shows them all and goes to the first', async () => {
      const page = await create();
      page.fill({ name: 'Oats', kcal: '370' });
      page.save();
      expect(page.errors().length).toBe(3);
      expect(page.focused).toEqual(['proteinG']);
    });
  });

  describe('the servings', () => {
    it('are added and removed', async () => {
      const page = await edit(OATS);
      await page.add('Cup', '90');
      expect(page.groups()).toEqual(['Bowl', 'Cup']);
      expect(page.el('.remove-serving')?.getAttribute('aria-label')).toBe('Remove Bowl');
      expect(page.focused).toEqual(['serving-name-1']);
      const focus = spyOn(page.el('#servings-heading')!, 'focus');
      page.click('.remove-serving');
      // Its button, which had the focus, is gone
      expect(focus).toHaveBeenCalledTimes(1);
      await page.settle();
      expect(page.groups()).toEqual(['Cup']);
      page.save();
      const req = page.sent('PUT');
      expect(req.request.body).toEqual({ ...OATS, servings: [{ name: 'Cup', grams: 90 }] });
      req.flush(foodFrom('1', OATS));
    });

    it('need a name and a weight of their own, each checked', async () => {
      const page = await edit(BAR);
      await page.add('', '');
      page.save();
      expect(page.errors()).toEqual(['Enter a name.', 'Enter the weight.']);
      expect(page.focused).toEqual(['serving-name-2', 'serving-name-2']);
    });

    it('have names that differ, whatever their case, the one values are typed for included', async () => {
      const page = await edit(BAR);
      await page.add(' bar', '60');
      page.save();
      expect(page.errors()).toEqual(['Another serving has this name.']);
      expect(page.focused).toEqual(['serving-name-2', 'serving-name-2']);
    });

    it('are at most 20', async () => {
      const servings = Array.from({ length: 19 }, (_, i) => ({ name: `Size ${i}`, grams: i + 1 }));
      const page = await edit({ ...OATS, servings });
      await page.add('Bowl', '45');
      expect(page.el('.add-serving')).toBeNull();
      expect(page.text('.servings-full')).toBe('A food can have at most 20 servings.');
    });

    it('are not added to by changing what the values are for', async () => {
      const servings = Array.from({ length: 20 }, (_, i) => ({ name: `Size ${i}`, grams: i + 1 }));
      const page = await edit({ ...BAR, servings });
      expect(page.fields()[1]).toEqual(['Weight of one serving in grams', '30']);
      await page.per('100g');
      await page.per('serving');
      expect(page.groups().length).toBe(20);
      expect(page.fields()[1]).toEqual(['Weight of one serving in grams', '30']);
    });
  });

  it('is deleted from its own page, which goes back first and then offers Undo', async () => {
    const softDelete = spyOn(TestBed.inject(UndoToastService), 'softDelete').and.resolveTo('deleted');
    const page = await edit(OATS);
    expect(page.text('.delete-item')).toBe('Delete food');
    page.click('.delete-item');
    const foods = TestBed.inject(FoodsService);
    expect(foods.foods()).toEqual([]);
    expect(outlet.pop).toHaveBeenCalledTimes(1);
    await page.settle();
    expect(softDelete).not.toHaveBeenCalled();
    page.fixture.destroy();
    await Promise.resolve();
    const job = softDelete.calls.mostRecent().args[0];
    expect(job.title).toBe('Oats deleted');
    job.restore();
    expect(foods.foods()!.length).toBe(1);
    job.commit().subscribe();
    http.expectOne({ method: 'DELETE', url: `${url}/1` }).flush(null, { status: 204, statusText: 'No Content' });
  });

  describe('saving', () => {
    const save = async () => {
      const page = await create();
      page.fill({ name: 'Oats', ...values });
      page.save();
      return page;
    };

    it('locks the form, and sends once however often Save is pressed', async () => {
      const page = await save();
      expect(page.locked()).toBeTrue();
      page.click('ion-footer .btn-primary');
      page.submit();
      page.sent('POST').flush(foodFrom('9', OATS));
    });

    for (const [name, fail, message] of [
      ['without a connection', (req: ReturnType<HttpTestingController['expectOne']>) => req.error(new ProgressEvent('offline')), 'Saving needs a connection. Check your internet and try again.'],
      ['when the food is gone', (req: ReturnType<HttpTestingController['expectOne']>) => req.flush(null, { status: 404, statusText: 'Not Found' }), 'This no longer exists. It may have been deleted on another device.'],
    ] as const) {
      it(`${name} says so and keeps everything typed, to save again`, async () => {
        const page = await save();
        fail(page.sent('POST'));
        await page.settle();
        expect(page.text('ion-footer [role="alert"]')).toBe(message);
        expect(page.locked()).toBeFalse();
        expect(page.fields().map(([, value]) => value)).toEqual(['Oats', '370', '13', '7', '60']);
        expect(outlet.pop).not.toHaveBeenCalled();
        page.save();
        expect(page.el('ion-footer [role="alert"]')).toBeNull();
        page.sent('POST').flush(foodFrom('9', OATS));
        expect(outlet.pop).toHaveBeenCalledTimes(1);
      });
    }

    it('goes nowhere when the user has left the page meanwhile, but keeps the food', async () => {
      load();
      const page = await save();
      spyOnProperty(TestBed.inject(Router), 'url').and.returnValue('/log');
      page.sent('POST').flush(foodFrom('9', OATS));
      expect(outlet.pop).not.toHaveBeenCalled();
      expect(TestBed.inject(FoodsService).foods()?.map(({ name }) => name)).toEqual(['Oats']);
    });

    it('leaves a new form at the same address open when the page was left meanwhile', async () => {
      const page = await save();
      page.fixture.destroy();
      page.sent('POST').flush(foodFrom('9', OATS));
      expect(outlet.pop).not.toHaveBeenCalled();
      expect(navigateBack).not.toHaveBeenCalled();
    });

    it('has the submit button that Enter needs', async () => {
      const page = await create();
      expect(page.el('form button[type="submit"]')).toBeTruthy();
    });

    it('gives the focus back when it fails', async () => {
      const page = await create();
      page.fill({ name: 'Oats', ...values });
      // Told, not really focused: Ionic, when an earlier spec has loaded it, hides the form at first
      const field = document.createElement('input');
      const focus = spyOn(field, 'focus');
      const active = spyOnProperty(document, 'activeElement').and.returnValue(field);
      page.submit();
      active.and.returnValue(document.body);
      page.sent('POST').flush(null, { status: 500, statusText: 'Internal Server Error' });
      page.fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
      expect(focus).toHaveBeenCalledTimes(1);
    });
  });

  describe('when the user changes', () => {
    it('closes for another user, showing nothing of the first', async () => {
      const page = await edit(OATS);
      page.fill({ name: 'Porridge' });
      page.save();
      const req = page.sent('PUT');
      auth.setSession(fakeToken({ id: 'u2' }), 'r2');
      await page.settle();
      expect(page.el('form')).toBeNull();
      expect(navigateRoot).toHaveBeenCalledOnceWith('/library');
      req.flush(null, { status: 500, statusText: 'Internal Server Error' });
      await page.settle();
      expect(page.el('[role="alert"]')).toBeNull();
      expect(outlet.pop).not.toHaveBeenCalled();
    });

    it('leaves signing out to open Login', async () => {
      spyOn(auth as unknown as { openLogin: () => void }, 'openLogin');
      const page = await edit(OATS);
      auth.logout();
      http.expectOne('/api/auth/logout').flush(null, { status: 204, statusText: 'No Content' });
      await page.settle();
      expect(page.el('form')).toBeNull();
      expect(navigateRoot).not.toHaveBeenCalled();
    });

    it('stays when the session is only renewed', async () => {
      const page = await edit(OATS);
      auth.setSession(fakeToken({ jti: 'renewed' }), 'r2');
      await page.settle();
      expect(page.field('name')?.value).toBe('Oats');
      expect(navigateRoot).not.toHaveBeenCalled();
    });
  });
});
