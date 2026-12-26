import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { ToastController } from '@ionic/angular';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { pageDriver } from '../../shared/page.testing';
import { BAR, OATS, foodFrom } from './food.testing';
import { LibraryPage } from './library.page';
import { recipeFrom } from './recipe.testing';

describe('LibraryPage', () => {
  let http: HttpTestingController;
  let toasts: jasmine.SpyObj<ToastController>;
  let endToast: (role: string) => void;
  const [bar, oats] = [foodFrom('1', BAR), foodFrom('2', OATS)];
  const serverError = { status: 500, statusText: 'Internal Server Error' };

  function create() {
    const fixture = TestBed.createComponent(LibraryPage);
    fixture.detectChanges();
    const page = pageDriver(fixture);
    const all = (selector: string) =>
      Array.from<HTMLElement>((fixture.nativeElement as HTMLElement).querySelectorAll(selector));
    return {
      ...page,
      fixture,
      all,
      names: () => all('.food-name').map((el) => el.textContent?.trim()),
      enter: () => {
        fixture.componentInstance.ionViewWillEnter();
        fixture.detectChanges();
        return http.expectOne({ method: 'GET', url: '/api/foods' });
      },
      search: (value: string) => {
        page.el('ion-searchbar')!.dispatchEvent(new CustomEvent('ionInput', { detail: { value } }));
        fixture.detectChanges();
      },
    };
  }

  /** The page with its foods on it */
  function open() {
    const page = create();
    page.enter().flush([bar, oats]);
    page.fixture.detectChanges();
    return page;
  }

  beforeEach(() => {
    const dismissed = new Promise<{ role: string }>((resolve) => (endToast = (role) => resolve({ role })));
    toasts = jasmine.createSpyObj<ToastController>('ToastController', ['create']);
    toasts.create.and.resolveTo({
      present: async () => undefined,
      onWillDismiss: () => dismissed,
      dismiss: async () => true,
    } as unknown as HTMLIonToastElement);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ToastController, useValue: toasts },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
  });

  afterEach(() => {
    http.verify();
    clearStoredSession();
  });

  it('has its large title, with New food beside it', () => {
    const { text, el } = open();
    expect(text('app-tab-header ion-title')).toBe('Library');
    expect(text('app-large-title ion-title')).toBe('Library');
    expect(text('app-large-title .new-item')).toBe('New food');
    expect(el<HTMLIonButtonElement>('.new-item')!.href).toBe('/library/foods/new');
  });

  it('shows each food with its values per 100 g, in the same order, and opens it for editing', () => {
    const { names, all } = open();
    expect(names()).toEqual(['Bar', 'Oats']);
    const lines = all('.food-values').map((el) => el.textContent?.replace(/\s+/g, ' ').trim());
    expect(lines).toEqual(['377 kcal P 31 F 0 C 40.3 per 100 g', '370 kcal P 13 F 7 C 60 per 100 g']);
    expect(all('ion-item').map((el) => (el as HTMLIonItemElement).href)).toEqual([
      '/library/foods/1',
      '/library/foods/2',
    ]);
  });

  it('reads the values out in words', () => {
    const { all } = open();
    expect(all('.food-values')[1].getAttribute('aria-hidden')).toBe('true');
    expect(all('ion-item .visually-hidden')[1].textContent?.replace(/\s+/g, ' ').trim()).toBe(
      '370 kcal, 13 g protein, 7 g fat and 60 g carbs per 100 g',
    );
  });

  describe('searching', () => {
    it('filters by name while typing, whatever the case or the spaces around it', () => {
      const { search, names } = open();
      search(' OA');
      expect(names()).toEqual(['Oats']);
      search('');
      expect(names()).toEqual(['Bar', 'Oats']);
    });

    it('says when no food matches', () => {
      const { search, names, text } = open();
      search('rice ');
      expect(names()).toEqual([]);
      expect(text('.empty-note')).toBe('No food with that name.');
    });
  });

  describe('loading', () => {
    it('shows a spinner until the foods are there', () => {
      const { enter, el, fixture } = create();
      const request = enter();
      expect(el('ion-spinner')?.getAttribute('aria-label')).toBe('Loading your foods');
      expect(el('.empty-note')).toBeNull();
      request.flush([oats]);
      fixture.detectChanges();
      expect(el('ion-spinner')).toBeNull();
    });

    it('says when there are no foods yet, with the one button for a new one there', () => {
      const { enter, el, text, fixture } = create();
      enter().flush([]);
      fixture.detectChanges();
      expect(text('.empty-state h2')).toBe('No foods yet');
      expect(text('.empty-state p')).toBe('Foods you create or log are kept here.');
      expect(el<HTMLIonButtonElement>('.empty-state .new-item')!.href).toBe('/library/foods/new');
      expect(el('app-large-title .new-item')).toBeNull();
      expect(el('ion-searchbar')).toBeTruthy();
    });

    it('says why it failed, and tries again', () => {
      const { enter, el, text, click, names, fixture } = create();
      enter().error(new ProgressEvent('offline'));
      fixture.detectChanges();
      expect(text('[role="alert"]')).toContain("This couldn't be loaded. Check your internet and try again.");
      expect(el('ion-spinner')).toBeNull();
      click('.try-again');
      expect(el('[role="alert"]')).toBeNull();
      http.expectOne('/api/foods').flush([oats]);
      fixture.detectChanges();
      expect(names()).toEqual(['Oats']);
    });

    it('keeps the foods it has while refreshing them, and when that fails', () => {
      const { enter, el, names, fixture } = open();
      const again = enter();
      expect(names()).toEqual(['Bar', 'Oats']);
      expect(el('ion-spinner')).toBeNull();
      again.flush(null, serverError);
      fixture.detectChanges();
      expect(names()).toEqual(['Bar', 'Oats']);
      expect(el('[role="alert"]')).toBeTruthy();
    });
  });

  describe('deleting', () => {
    const deleteBar = async (page: ReturnType<typeof open>) => {
      page.click('ion-item-option');
      await page.settle();
    };

    it('hides the food at once and offers Undo, which brings it back', async () => {
      const page = open();
      expect(page.el('ion-item-option')?.getAttribute('aria-label')).toBe('Delete Bar');
      await deleteBar(page);
      expect(page.names()).toEqual(['Oats']);
      expect(toasts.create).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({ header: 'Bar deleted', message: undefined }),
      );
      endToast('cancel');
      await page.settle();
      expect(page.names()).toEqual(['Bar', 'Oats']);
    });

    it('sends the delete once Undo runs out', async () => {
      const page = open();
      await deleteBar(page);
      endToast('timeout');
      await page.settle();
      http
        .expectOne({ method: 'DELETE', url: '/api/foods/1' })
        .flush(null, { status: 204, statusText: 'No Content' });
      await page.settle();
      expect(page.names()).toEqual(['Oats']);
    });

    it('keeps the food hidden when the list is refreshed before the delete is sent', async () => {
      const page = open();
      await deleteBar(page);
      page.enter().flush([bar, oats]);
      page.fixture.detectChanges();
      expect(page.names()).toEqual(['Oats']);
      endToast('cancel');
      await page.settle();
    });

    it('brings the food back and says so when the delete fails', async () => {
      const page = open();
      await deleteBar(page);
      endToast('timeout');
      await page.settle();
      http.expectOne('/api/foods/1').flush(null, serverError);
      await page.settle();
      expect(page.names()).toEqual(['Bar', 'Oats']);
      expect(toasts.create.calls.mostRecent().args[0]).toEqual(
        jasmine.objectContaining({ message: "Couldn't delete the food", color: 'danger' }),
      );
    });

    it('says that there are no foods once the last one is deleted', async () => {
      const page = create();
      page.enter().flush([bar]);
      page.fixture.detectChanges();
      await deleteBar(page);
      expect(page.text('.empty-state h2')).toBe('No foods yet');
      endToast('cancel');
      await page.settle();
    });
  });

  it('starts again for another user who takes over the session', () => {
    const { fixture, search, names, el } = open();
    search('oats');
    TestBed.inject(AuthService).setSession(fakeToken({ id: 'u2' }), 'r2');
    fixture.detectChanges();
    expect(names()).toEqual([]);
    http.expectOne('/api/foods').flush([bar]);
    fixture.detectChanges();
    expect(names()).toEqual(['Bar']);
    expect(el<HTMLIonSearchbarElement>('ion-searchbar')?.value).toBe('');
  });

  describe('the recipes', () => {
    const porridge = recipeFrom('r1', { name: 'Porridge', servings: 3, of: [[oats, 80], [bar, 1000]] });
    const muesli = recipeFrom('r2', { name: 'Muesli', servings: 2, of: [[oats, 100]] });

    /** The page, open on its foods, turned to the recipes */
    const choose = (page: ReturnType<typeof create>, value: string) => {
      page.el('ion-segment')!.dispatchEvent(new CustomEvent('ionChange', { detail: { value } }));
      page.fixture.detectChanges();
    };
    const openRecipes = (...list: (typeof porridge)[]) => {
      const page = open();
      choose(page, 'recipes');
      http.expectOne({ method: 'GET', url: '/api/recipes' }).flush(list);
      page.fixture.detectChanges();
      return page;
    };

    it('are asked for once they are shown, each with the values of a serving, and open for editing', () => {
      const page = openRecipes(muesli, porridge);
      expect(page.names()).toEqual(['Muesli', 'Porridge']);
      expect(page.all('.food-values').map((el) => el.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
        '185 kcal P 6.5 F 3.5 C 30 a serving',
        '1,354 kcal P 106.8 F 1.9 C 150.4 a serving',
      ]);
      expect(page.all('ion-item').map((el) => (el as HTMLIonItemElement).href)).toEqual([
        '/library/recipes/r2',
        '/library/recipes/r1',
      ]);
      expect(page.text('app-large-title ion-button')).toBe('New recipe');
      expect(page.el<HTMLIonButtonElement>('app-large-title ion-button')!.href).toBe('/library/recipes/new');
    });

    it('are searched by name, and the search starts again on turning to the foods', () => {
      const page = openRecipes(muesli, porridge);
      expect(page.el('ion-searchbar')!.getAttribute('aria-label')).toBe('Search recipes');
      page.search('POR');
      expect(page.names()).toEqual(['Porridge']);
      page.search('soup');
      expect(page.text('.empty-note')).toBe('No recipe with that name.');
      choose(page, 'foods');
      http.expectOne('/api/foods').flush([bar, oats]);
      page.fixture.detectChanges();
      expect(page.names()).toEqual(['Bar', 'Oats']);
      expect(page.text('app-large-title .new-item')).toBe('New food');
    });

    it('are asked for again when the page is entered with them on it', () => {
      const page = openRecipes(muesli);
      page.fixture.componentInstance.ionViewWillEnter();
      http.expectOne('/api/recipes').flush([muesli, porridge]);
      page.fixture.detectChanges();
      expect(page.names()).toEqual(['Muesli', 'Porridge']);
    });

    it('say when there are none yet, and why they could not be loaded', () => {
      const page = openRecipes();
      expect(page.text('.empty-state h2')).toBe('No recipes yet');
      expect(page.text('.empty-state .new-item')).toBe('New recipe');
      page.fixture.componentInstance.ionViewWillEnter();
      http.expectOne('/api/recipes').error(new ProgressEvent('offline'));
      page.fixture.detectChanges();
      expect(page.text('[role="alert"]')).toContain("This couldn't be loaded.");
      choose(page, 'foods');
      expect(page.el('[role="alert"]')).toBeNull();
      http.expectOne('/api/foods').flush([]);
    });

    it('are deleted by swiping, with Undo', async () => {
      const page = openRecipes(muesli, porridge);
      page.click('ion-item-option');
      await page.settle();
      expect(page.names()).toEqual(['Porridge']);
      expect(toasts.create).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({ header: 'Muesli deleted' }),
      );
      endToast('timeout');
      await page.settle();
      http
        .expectOne({ method: 'DELETE', url: '/api/recipes/r2' })
        .flush(null, { status: 204, statusText: 'No Content' });
      await page.settle();
      expect(page.names()).toEqual(['Porridge']);
    });
  });
});
