import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { IonRouterOutlet, NavController } from '@ionic/angular';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { Food, FoodsService, SaveFood } from '../../core/foods.service';
import { pageDriver } from '../../shared/page.testing';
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
      fields: () => page.inputs().map((input) => [input.label, input.value]),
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

    it('per serving: sends the values with the weight, and that serving first', async () => {
      const page = await create();
      await page.per('serving');
      expect(page.fields()).toEqual([
        ['Name', ''],
        ['Serving name', 'Serving'],
        ['Weight (g)', ''],
        ['Calories (kcal)', ''],
        ['Protein (g)', ''],
        ['Fat (g)', ''],
        ['Carbs (g)', ''],
      ]);
      page.fill({ name: 'Bar', 'serving-name-0': 'Bar', 'serving-grams-0': '30' });
      page.fill({ kcal: '113', proteinG: '9.3', fatG: '0', carbsG: '12.1' });
      await page.add('Box', '180');
      page.save();
      const req = page.sent('POST');
      expect(req.request.body).toEqual(BAR);
      req.flush(foodFrom('9', BAR));
    });

    it('per serving without a name for it: only the weight counts', async () => {
      const page = await create();
      await page.per('serving');
      page.fill({ name: 'Bar', 'serving-name-0': ' ', 'serving-grams-0': '30', ...values, kcal: '113' });
      page.fill({ proteinG: '9', fatG: '0', carbsG: '12' });
      page.save();
      const req = page.sent('POST');
      expect(req.request.body).toEqual({
        name: 'Bar',
        nutrition: { grams: 30, kcal: 113, proteinG: 9, fatG: 0, carbsG: 12 },
        servings: [],
      });
      req.flush(foodFrom('9', BAR));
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
      expect(page.text('#servings-heading')).toBe('Other servings');
      expect(page.fields()).toEqual([
        ['Name', 'Bar'],
        ['Serving name', 'Bar'],
        ['Weight (g)', '30'],
        kcal,
        proteinG,
        fatG,
        carbsG,
        ['Name', 'Box'],
        ['Weight (g)', '180'],
      ]);
    });

    it('leaves the serving name empty when no serving has that weight', async () => {
      const page = await edit({ ...BAR, servings: [{ name: 'Box', grams: 180 }] });
      expect(page.fields().slice(1, 3)).toEqual([
        ['Serving name', ''],
        ['Weight (g)', '30'],
      ]);
    });

    for (const [name, food] of [
      ['per 100 g', OATS],
      ['per serving', BAR],
      ['whose serving is not the first', { ...BAR, servings: [...BAR.servings].reverse() }],
      ['whose weight has no serving', { ...BAR, servings: [{ name: 'Box', grams: 180 }] }],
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
    it('keeps the serving when they become per 100 g, and back again', async () => {
      const page = await edit(BAR);
      const before = page.fields();
      await page.per('100g');
      expect(page.fields().slice(-4)).toEqual([
        ['Name', 'Bar'],
        ['Weight (g)', '30'],
        ['Name', 'Box'],
        ['Weight (g)', '180'],
      ]);
      await page.per('serving');
      expect(page.fields()).toEqual(before);
    });

    it('gives the values back to their serving when it is not the first', async () => {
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
      expect(page.fields().slice(1, 3)).toEqual([
        ['Serving name', 'Box'],
        ['Weight (g)', '180'],
      ]);
    });

    it('keeps a serving that has a name but no weight yet', async () => {
      const page = await create();
      await page.per('serving');
      page.fill({ 'serving-name-0': 'Scoop' });
      await page.add('Cup', '240');
      await page.per('100g');
      expect(page.groups()).toEqual(['Cup']);
      await page.per('serving');
      expect(page.fields().slice(1, 3)).toEqual([
        ['Serving name', 'Scoop'],
        ['Weight (g)', ''],
      ]);
      expect(page.groups()).toEqual(['Cup']);
    });

    it('makes no serving of one that was not filled in', async () => {
      const page = await create();
      await page.per('serving');
      await page.per('100g');
      expect(page.groups()).toEqual([]);
      await page.per('serving');
      expect(page.field('serving-name-0')?.value).toBe('Serving');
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
        page.save();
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
      expect(page.focused).toEqual(['serving-name-2']);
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
      expect(page.focused).toEqual(['serving-name-3', 'serving-name-3']);
    });

    it('have names that differ, whatever their case, the one values are typed for included', async () => {
      const page = await edit(BAR);
      await page.add(' bar', '60');
      page.save();
      expect(page.errors()).toEqual(['Another serving has this name.']);
      expect(page.focused).toEqual(['serving-name-3', 'serving-name-3']);
    });

    it('are at most 20', async () => {
      const servings = Array.from({ length: 19 }, (_, i) => ({ name: `Size ${i}`, grams: i + 1 }));
      const page = await edit({ ...OATS, servings });
      await page.add('Bowl', '45');
      expect(page.el('.add-serving')).toBeNull();
      expect(page.text('.servings-full')).toBe('A food can have at most 20 servings.');
    });

    it('count the one values are typed for among the 20', async () => {
      const servings = Array.from({ length: 20 }, (_, i) => ({ name: `Size ${i}`, grams: i + 1 }));
      const page = await edit({ ...BAR, servings });
      expect(page.field('serving-name-20')?.value).toBe('');
      page.fill({ 'serving-name-20': 'Bar' });
      page.save();
      expect(page.errors()).toEqual(['A food can have at most 20 servings. Leave this empty, or remove one.']);

      // Per 100 g it joins the list
      await page.per('100g');
      page.save();
      expect(page.errors()).toEqual(['A food can have at most 20 servings. Remove one.']);
      expect(page.focused).toEqual(['serving-name-20', 'serving-name-20']);
    });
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
