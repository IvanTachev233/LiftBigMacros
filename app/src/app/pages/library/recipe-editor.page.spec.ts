import { TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { IonRouterOutlet, NavController } from '@ionic/angular';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { Food, FoodsService, SaveFood } from '../../core/foods.service';
import { Recipe, RecipesService } from '../../core/recipes.service';
import { pageDriver } from '../../shared/page.testing';
import { UndoToastService } from '../../shared/ui/undo-toast.service';
import { FullModalService } from '../../shared/ui/full-modal.service';
import { NOT_FOUND, NO_CONTENT, SERVER_ERROR, logProviders } from '../log/log.testing';
import { FoodPickerComponent, PickedFoods } from './food-picker.component';
import { OATS, foodFrom } from './food.testing';
import { RecipeEditorPage } from './recipe-editor.page';
import { recipeFrom, withoutFood } from './recipe.testing';

describe('RecipeEditorPage', () => {
  let http: HttpTestingController;
  let auth: AuthService;
  let outlet: jasmine.SpyObj<IonRouterOutlet>;
  let navigateRoot: jasmine.Spy;
  let navigateForward: jasmine.Spy;
  let openPicker: jasmine.Spy;
  const route = { snapshot: { paramMap: convertToParamMap({}) } };
  const url = '/api/recipes';

  const plain = (name: string, kcal: number, proteinG: number, fatG: number, carbsG: number): SaveFood => ({
    name,
    nutrition: { grams: 100, kcal, proteinG, fatG, carbsG },
    servings: [],
  });
  const oats = foodFrom('f1', OATS);
  const milk = foodFrom('f2', plain('Milk', 64, 3.3, 3.6, 4.7));
  const salt = foodFrom('f3', plain('Salt mix', 5, 5, 5, 5));
  const foods = [milk, oats, salt];
  const porridge = recipeFrom('r1', { name: 'Porridge', servings: 3, cookedGrams: 450, of: [[oats, 80], [milk, 400]] });

  beforeEach(() => {
    outlet = jasmine.createSpyObj<IonRouterOutlet>('IonRouterOutlet', ['canGoBack', 'pop']);
    outlet.canGoBack.and.returnValue(true);
    outlet.pop.and.resolveTo(true);
    TestBed.configureTestingModule({
      providers: [
        ...logProviders,
        { provide: IonRouterOutlet, useValue: outlet },
        { provide: ActivatedRoute, useValue: route },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
    auth.setSession(fakeToken(), 'r1');
    openPicker = spyOn(TestBed.inject(FullModalService), 'open').and.resolveTo({ role: 'cancel' });
    navigateRoot = spyOn(TestBed.inject(NavController), 'navigateRoot').and.resolveTo(true);
    navigateForward = spyOn(TestBed.inject(NavController), 'navigateForward').and.resolveTo(true);
  });

  afterEach(() => {
    http.verify();
    clearStoredSession();
  });

  const loadFoods = (list = foods) => {
    TestBed.inject(FoodsService).load().subscribe();
    http.expectOne('/api/foods').flush(list);
  };
  const loadRecipes = (...list: Recipe[]) => {
    TestBed.inject(RecipesService).load().subscribe();
    http.expectOne(url).flush(list);
  };

  async function create(id?: string) {
    route.snapshot.paramMap = convertToParamMap(id ? { id } : {});
    const fixture = TestBed.createComponent(RecipeEditorPage);
    const page = pageDriver(fixture);
    await page.settle();
    const all = (selector: string) =>
      Array.from<HTMLElement>((fixture.nativeElement as HTMLElement).querySelectorAll(selector));
    const words = (el: HTMLElement) => el.textContent!.replace(/\s+/g, ' ').trim();
    const weights = () => page.inputs().filter((input) => input.getAttribute('name')?.startsWith('grams-'));
    const type = (input: HTMLIonInputElement, value: string) => {
      input.value = value;
      input.dispatchEvent(new CustomEvent('ionInput', { detail: { value } }));
      fixture.detectChanges();
    };
    return {
      ...page,
      fixture,
      errors: () => all('.field-error').map(words),
      /** "Oats 296 kcal" for each ingredient */
      lines: () => all('.ingredient-text').map(words),
      weights: () => weights().map(({ value }) => value),
      weigh: (at: number, value: string) => type(weights()[at], value),
      /** "184 kcal", then the grams and the share of each macro, of one serving */
      serving: () => [words(page.el('.summary-kcal .num')!), ...all('.summary-macro').map(words)],
      /** The headings and figures of the cards below: "Whole recipe 552 kcal 23.6 g 20 g 66.8 g" */
      totals: () =>
        all('app-values-card').map((card) =>
          [card.previousElementSibling!, ...Array.from(card.querySelectorAll('dd'))]
            .map((el) => words(el as HTMLElement))
            .join(' '),
        ),
      pick: async (food: Food, grams?: string) => {
        openPicker.and.callFake(async (_: unknown, { props }: { props: PickedFoods }) => {
          props.add(food);
          return { role: 'cancel' };
        });
        page.click('.add-ingredient');
        await page.settle();
        await page.settle();
        if (grams !== undefined) type(weights().slice(-1)[0], grams);
      },
      save: () => page.click('ion-footer .btn-primary'),
      locked: () =>
        page.el('form')!.hasAttribute('inert') && page.el<HTMLIonButtonElement>('ion-footer .btn-primary')!.disabled,
    };
  }

  const createNew = async () => {
    loadFoods();
    return create();
  };
  const edit = async (recipe = porridge, list = foods) => {
    loadFoods(list);
    loadRecipes(recipe);
    return create(recipe.id);
  };
  const put = () => http.expectOne({ method: 'PUT', url: `${url}/r1` });

  describe('the totals', () => {
    it('add what each ingredient shows, and give a serving and 100 g of the cooked recipe', async () => {
      const page = await createNew();
      expect(page.serving()).toEqual(['0', '0 gProtein–', '0 gFat–', '0 gCarbs–']);
      expect(page.totals()).toEqual([]);
      await page.pick(oats, '80');
      expect(page.lines()).toEqual(['Oats 296 kcal']);
      await page.pick(milk, '400');
      expect(page.lines()).toEqual(['Oats 296 kcal', 'Milk 256 kcal']);
      expect(page.totals()).toEqual(['Whole recipe 552 kcal 23.6 g 20 g 66.8 g']);
      expect(page.serving()[0]).toBe('552');
      page.fill({ servings: '3' });
      expect(page.serving()).toEqual(['184', '7.9 gProtein17%', '6.7 gFat33%', '22.3 gCarbs48%']);
      page.fill({ cookedGrams: '450' });
      expect(page.totals()).toEqual([
        'Whole recipe 552 kcal 23.6 g 20 g 66.8 g',
        'Per 100 g 123 kcal 5.2 g 4.4 g 14.8 g',
      ]);
    });

    it('round each ingredient before adding, as a day does with the same foods', async () => {
      const page = await createNew();
      // 0.25 g of each macro is 0.3 on a day
      await page.pick(salt, '5');
      await page.pick(salt, '5');
      expect(page.totals()).toEqual(['Whole recipe 1 kcal 0.6 g 0.6 g 0.6 g']);
    });

    it('follow every change of a weight and of the list', async () => {
      const page = await edit();
      page.weigh(0, '40');
      expect(page.lines()[0]).toBe('Oats 148 kcal');
      expect(page.totals()[0]).toBe('Whole recipe 404 kcal 18.4 g 17.2 g 42.8 g');
      page.click('.remove-ingredient');
      await page.settle();
      expect(page.lines()).toEqual(['Milk 256 kcal']);
      expect(page.totals()[0]).toBe('Whole recipe 256 kcal 13.2 g 14.4 g 18.8 g');
    });

    it('leave out what has no right weight, servings or cooked weight yet', async () => {
      const page = await edit();
      page.weigh(1, '');
      expect(page.lines()).toEqual(['Oats 296 kcal', 'Milk']);
      page.fill({ servings: '0', cookedGrams: 'a' });
      expect(page.totals()).toEqual(['Whole recipe 296 kcal 10.4 g 5.6 g 48 g']);
      expect(page.serving()[0]).toBe('–');
    });

    it('are exactly those of the API for a recipe that was only opened', async () => {
      const page = await edit();
      expect(page.totals()).toEqual([
        'Whole recipe 552 kcal 23.6 g 20 g 66.8 g',
        'Per 100 g 123 kcal 5.2 g 4.4 g 14.8 g',
      ]);
      expect(page.serving()[0]).toBe('184');
    });

    it('use a food as it is now, when it was corrected since the recipes were loaded', async () => {
      const page = await edit(porridge, [milk, foodFrom('f1', { ...OATS, name: 'Rolled oats', nutrition: { ...OATS.nutrition, kcal: 400 } })]);
      expect(page.lines()[0]).toBe('Rolled oats 320 kcal');
      expect(page.totals()[0]).toContain('576 kcal');
    });

    it('come from the ingredient itself when its food is gone, and are "about" once its weight is changed', async () => {
      const page = await edit(withoutFood(porridge, 'f1'), [milk]);
      expect(page.lines()[0]).toBe('Oats 296 kcal');
      expect(page.totals()[0]).toContain('Whole recipe 552 kcal');
      expect(page.el('.about-note')).toBeNull();
      page.weigh(0, '40');
      expect(page.lines()[0]).toBe('Oats About 148 kcal');
      expect(page.totals()[0]).toBe('Whole recipe 404 kcal 18.4 g 17.2 g 42.8 g');
      expect(page.text('.about-note')).toBe('About, as the food of an ingredient was deleted.');
    });
  });

  describe('a new recipe', () => {
    it('is sent as typed, is in the list at once, and goes back to where it was opened', async () => {
      loadRecipes();
      const page = await createNew();
      expect(page.text('ion-title')).toBe('New recipe');
      page.fill({ name: ' Porridge ', servings: '3', cookedGrams: '450,5' });
      await page.pick(oats, '80');
      expect(openPicker).toHaveBeenCalledOnceWith(FoodPickerComponent, jasmine.objectContaining({ label: 'Add ingredient' }));
      await page.pick(milk, '400');
      page.save();
      const req = http.expectOne({ method: 'POST', url });
      expect(req.request.body).toEqual({
        name: 'Porridge',
        servings: 3,
        cookedGrams: 450.5,
        ingredients: [
          { foodId: 'f1', grams: 80 },
          { foodId: 'f2', grams: 400 },
        ],
      });
      expect(page.locked()).toBeTrue();
      req.flush(porridge);
      expect(outlet.pop).toHaveBeenCalledTimes(1);
      expect(TestBed.inject(RecipesService).recipes()).toEqual([porridge]);
    });

    it('can be saved once it has a name, an ingredient and servings, of which it starts with 1', async () => {
      const page = await createNew();
      const off = () => page.el<HTMLIonButtonElement>('ion-footer .btn-primary')!.disabled;
      expect(page.field('servings')!.value).toBe('1');
      expect(page.text('.no-ingredients')).toBe('Add the foods that go in, with their weights.');
      page.fill({ name: 'Porridge' });
      expect(off()).toBeTrue();
      await page.pick(oats);
      expect(off()).toBeFalse();
      page.fill({ servings: '' });
      expect(off()).toBeTrue();
      expect(page.el('.delete-item')).toBeNull();
    });

    it('takes several foods from one visit to the picker, each with its usual weight, and gives one back', async () => {
      const page = await createNew();
      openPicker.and.callFake(async (_: unknown, { props }: { props: PickedFoods }) => {
        props.add(oats);
        props.takeBack(props.add(salt));
        props.add(milk);
        expect(props.isFull()).toBeFalse();
        return { role: 'cancel' };
      });
      page.click('.add-ingredient');
      await page.settle();
      expect(page.lines()).toEqual(['Oats 168 kcal', 'Milk 64 kcal']);
      expect(page.weights()).toEqual(['45.5', '100']);
    });

    it('needs no cooked weight', async () => {
      const page = await createNew();
      page.fill({ name: 'Porridge', servings: '3' });
      await page.pick(oats, '80');
      page.save();
      const req = http.expectOne({ method: 'POST', url });
      expect(req.request.body.cookedGrams).toBeNull();
      req.flush(porridge);
    });

    it('takes a food made on the way as its next ingredient', async () => {
      const page = await createNew();
      page.fill({ name: 'Porridge' });
      await page.pick(oats, '80');
      openPicker.and.resolveTo({ role: 'new-food' });
      page.click('.add-ingredient');
      await page.settle();
      expect(navigateForward).toHaveBeenCalledOnceWith('/library/foods/new');
      TestBed.inject(FoodsService).save(plain('Honey', 300, 0, 0, 80)).subscribe();
      http.expectOne('/api/foods').flush(foodFrom('f9', plain('Honey', 300, 0, 0, 80)));
      page.fixture.componentInstance.ionViewDidEnter();
      await page.settle();
      expect(page.lines()).toEqual(['Oats 296 kcal', 'Honey 300 kcal']);
      expect(page.weights()).toEqual(['80', '100']);
      expect(page.field('name')!.value).toBe('Porridge');
      // Only once
      page.fixture.componentInstance.ionViewDidEnter();
      await page.settle();
      expect(page.lines().length).toBe(2);
    });

    it('adds nothing when the picker, or the form of the new food, was left', async () => {
      const page = await createNew();
      page.click('.add-ingredient');
      await page.settle();
      openPicker.and.resolveTo({ role: 'new-food' });
      page.click('.add-ingredient');
      await page.settle();
      page.fixture.componentInstance.ionViewDidEnter();
      await page.settle();
      expect(page.lines()).toEqual([]);
    });
  });

  describe('editing', () => {
    it('opens the recipe as it was saved', async () => {
      const page = await edit();
      expect(page.text('ion-title')).toBe('Edit recipe');
      expect(page.field('name')!.value).toBe('Porridge');
      expect(page.weights()).toEqual(['80', '400']);
      expect(page.field('servings')!.value).toBe('3');
      expect(page.field('cookedGrams')!.value).toBe('450');
    });

    it('sends an ingredient id only for a line whose food is gone', async () => {
      const page = await edit(withoutFood(porridge, 'f1'), [milk]);
      page.weigh(0, '90');
      page.save();
      const req = put();
      expect(req.request.body.ingredients).toEqual([
        { ingredientId: 'r1-i1', grams: 90 },
        { foodId: 'f2', grams: 400 },
      ]);
      req.flush(porridge);
      expect(outlet.pop).toHaveBeenCalledTimes(1);
    });

    it('is deleted from its own page, with Undo on the page before it', async () => {
      const softDelete = spyOn(TestBed.inject(UndoToastService), 'softDelete').and.resolveTo('deleted');
      const page = await edit();
      expect(page.text('.delete-item')).toBe('Delete recipe');
      page.click('.delete-item');
      expect(TestBed.inject(RecipesService).recipes()).toEqual([]);
      expect(outlet.pop).toHaveBeenCalledTimes(1);
      page.fixture.destroy();
      await Promise.resolve();
      expect(softDelete.calls.mostRecent().args[0].title).toBe('Porridge deleted');
    });

    it('keeps a food whose delete can still be undone', async () => {
      loadFoods();
      loadRecipes(porridge);
      TestBed.inject(FoodsService).hide('f2');
      const page = await create('r1');
      page.save();
      const req = put();
      expect(req.request.body.ingredients[1]).toEqual({ foodId: 'f2', grams: 400 });
      req.flush(porridge);
    });

    it('also when the food was deleted here after the recipes were loaded', async () => {
      loadFoods();
      loadRecipes(porridge);
      TestBed.inject(FoodsService).delete('f2').subscribe();
      http.expectOne('/api/foods/f2').flush(null, NO_CONTENT);
      const page = await create('r1');
      expect(page.lines()[1]).toBe('Milk 256 kcal');
      page.save();
      const req = put();
      expect(req.request.body.ingredients[1]).toEqual({ ingredientId: 'r1-i2', grams: 400 });
      req.flush(porridge);
    });

    it('goes on from the last answer, whose ingredients have new ids', async () => {
      const gone = withoutFood(porridge, 'f1');
      const first = await edit(gone, [milk]);
      first.save();
      put().flush({ ...gone, ingredients: gone.ingredients.map((line, i) => ({ ...line, id: `new${i}` })) });
      first.fixture.destroy();
      const page = await create('r1');
      page.save();
      const req = put();
      expect(req.request.body.ingredients[0]).toEqual({ ingredientId: 'new0', grams: 80 });
      req.flush(gone);
    });

    it('loads the foods and the recipes first when they are not there yet', async () => {
      const page = await create('r1');
      expect(page.el('ion-spinner')).toBeTruthy();
      expect(page.el('ion-footer')).toBeNull();
      http.expectOne('/api/foods').flush(foods);
      http.expectOne(url).flush([porridge]);
      await page.settle();
      expect(page.lines()).toEqual(['Oats 296 kcal', 'Milk 256 kcal']);
    });

    it('says why they could not be loaded, and tries again', async () => {
      const page = await create('r1');
      http.expectOne('/api/foods').flush(foods);
      http.expectOne(url).error(new ProgressEvent('offline'));
      await page.settle();
      expect(page.text('[role="alert"]')).toContain("This couldn't be loaded.");
      page.click('.try-again');
      http.expectOne('/api/foods').flush(foods);
      http.expectOne(url).flush([porridge]);
      await page.settle();
      expect(page.field('name')!.value).toBe('Porridge');
    });

    it('says that a recipe no longer exists, once it has asked for the latest', async () => {
      const page = await create('gone');
      http.expectOne('/api/foods').flush(foods);
      http.expectOne(url).flush([porridge]);
      await page.settle();
      expect(page.text('[role="alert"]')).toBe('This recipe no longer exists.');
      expect(page.el('form')).toBeNull();
    });
  });

  describe('the limits', () => {
    const number = 'Enter a number, such as 12.5.';
    const decimals = 'Use at most one decimal place, and nothing between thousands.';
    for (const [name, value, message] of [
      ['name', ' ', 'Enter a name.'],
      ['name', 'x'.repeat(101), 'Use at most 100 characters.'],
      ['grams-0', '', 'Enter the weight.'],
      ['grams-0', '0', 'Use at least 0.1 g.'],
      ['grams-0', '10000.1', 'Use at most 10000 g.'],
      ['grams-0', '1,000', decimals],
      ['servings', '', 'Enter how many servings it makes.'],
      ['servings', '0.9', 'Enter 1 to 100.'],
      ['servings', '100.1', 'Enter 1 to 100.'],
      ['servings', 'four', number],
      ['cookedGrams', '0', 'Use at least 0.1 g.'],
      ['cookedGrams', '50000.1', 'Use at most 50000 g.'],
    ] as const) {
      it(`refuses "${value.slice(0, 12)}" for ${name}: ${message}`, async () => {
        const page = await edit();
        page.fill({ [name]: value });
        expect(page.errors()).toEqual([]);
        page.submit();
        expect(page.errors()).toEqual([message]);
        // Ionic, when an earlier spec has loaded it, moves the attribute to the input inside
        const field = page.field(name)!;
        const described = field.closest('[aria-describedby]') ?? field.querySelector('[aria-describedby]');
        expect(described?.getAttribute('aria-describedby')?.split(' ')).toContain(page.el('.field-error')!.id);
      });
    }

    it('accept the most and the least of each', async () => {
      const page = await edit();
      page.fill({ name: 'x'.repeat(100), servings: '100', cookedGrams: '50000', 'grams-0': '10000', 'grams-1': '0.1' });
      page.save();
      put().flush(porridge);
    });

    it('ask for at least one food', async () => {
      const page = await createNew();
      page.fill({ name: 'Porridge', servings: '3' });
      // Enter, as the button is off
      page.submit();
      expect(page.errors()).toEqual(['Add at least one food.']);
      await page.pick(oats, '80');
      expect(page.errors()).toEqual([]);
    });

    it('take at most 100 foods', async () => {
      const page = await edit(recipeFrom('r1', { name: 'Big', of: Array.from({ length: 99 }, () => [oats, 1]) }));
      expect(page.el('.ingredients-full')).toBeNull();
      await page.pick(milk, '1');
      expect(page.text('.ingredients-full')).toBe('A recipe can have at most 100 foods.');
      expect(page.el('.add-ingredient')).toBeNull();
    });
  });

  describe('when saving fails', () => {
    const relinked = (recipe: Recipe) => {
      http.expectOne('/api/foods').flush([milk]);
      http.expectOne(url).flush([recipe]);
    };

    it('without a connection keeps what was typed, to save again', async () => {
      const page = await edit();
      page.weigh(0, '90');
      page.save();
      put().error(new ProgressEvent('offline'));
      await page.settle();
      expect(page.text('ion-footer [role="alert"]')).toBe('Saving needs a connection. Check your internet and try again.');
      expect(page.locked()).toBeFalse();
      expect(page.weights()).toEqual(['90', '400']);
      page.save();
      put().flush(porridge);
      expect(outlet.pop).toHaveBeenCalledTimes(1);
    });

    it('saves again by itself when the answer to the last save was lost, with the new ids', async () => {
      const gone = withoutFood(porridge, 'f1');
      const page = await edit(gone, [milk]);
      page.save();
      put().error(new ProgressEvent('offline'));
      await page.settle();
      page.save();
      put().flush(null, NOT_FOUND);
      relinked({ ...gone, ingredients: gone.ingredients.map((line, i) => ({ ...line, id: `new${i}` })) });
      const again = put();
      expect(again.request.body.ingredients).toEqual([
        { ingredientId: 'new0', grams: 80 },
        { foodId: 'f2', grams: 400 },
      ]);
      again.flush(gone);
      expect(outlet.pop).toHaveBeenCalledTimes(1);
    });

    it('saves again by itself when a food was deleted on another device', async () => {
      const page = await edit();
      page.save();
      put().flush(null, NOT_FOUND);
      relinked(withoutFood(porridge, 'f1'));
      const again = put();
      expect(again.request.body.ingredients[0]).toEqual({ ingredientId: 'r1-i1', grams: 80 });
      again.flush(porridge);
    });

    it('asks to remove a new line whose food was deleted meanwhile', async () => {
      const page = await edit();
      await page.pick(salt, '5');
      page.save();
      put().flush(null, NOT_FOUND);
      http.expectOne('/api/foods').flush([milk, oats]);
      http.expectOne(url).flush([porridge]);
      await page.settle();
      expect(page.errors()).toEqual(['This food was deleted. Remove it.']);
      expect(page.locked()).toBeFalse();
    });

    it('says so when the recipe itself is gone, and asks only once', async () => {
      const page = await edit();
      page.save();
      put().flush(null, NOT_FOUND);
      http.expectOne('/api/foods').flush(foods);
      http.expectOne(url).flush([]);
      await page.settle();
      expect(page.text('ion-footer [role="alert"]')).toBe('This no longer exists. It may have been deleted on another device.');
      expect(page.weights()).toEqual(['80', '400']);
    });

    it('says so when it fails the second time too', async () => {
      const page = await edit();
      page.save();
      put().flush(null, NOT_FOUND);
      relinked(porridge);
      put().flush(null, SERVER_ERROR);
      await page.settle();
      expect(page.text('ion-footer [role="alert"]')).toBe('Something went wrong. Please try again.');
      expect(page.locked()).toBeFalse();
    });
  });

  it('closes for another user, showing nothing of the first', async () => {
    const page = await edit();
    auth.setSession(fakeToken({ id: 'u2' }), 'r2');
    await page.settle();
    expect(page.el('form')).toBeNull();
    expect(navigateRoot).toHaveBeenCalledOnceWith('/library');
  });
});
