import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { FoodsService } from '../../core/foods.service';
import { pageDriver } from '../../shared/page.testing';
import { SERVER_ERROR, logProviders, putInModal } from '../log/log.testing';
import { FoodPickerComponent, PickedFoods } from './food-picker.component';
import { BAR, OATS, foodFrom } from './food.testing';

describe('FoodPickerComponent', () => {
  let fixture: ComponentFixture<FoodPickerComponent>;
  let picker: ReturnType<typeof pageDriver>;
  let http: HttpTestingController;
  let dismiss: jasmine.Spy;
  let recipe: jasmine.SpyObj<PickedFoods>;
  const [bar, oats] = [foodFrom('f1', BAR), foodFrom('f2', OATS)];

  const names = () =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.food-name')).map((el) => el.textContent!.trim());
  const open = () => {
    fixture = TestBed.createComponent(FoodPickerComponent);
    ({ dismiss } = putInModal(fixture));
    Object.assign(fixture.componentInstance, recipe);
    picker = pageDriver(fixture);
    fixture.detectChanges();
  };
  const answer = (recent = [oats]) => {
    const lists = [...http.match('/api/foods/recent'), ...http.match('/api/foods/frequent')];
    // Those of a load that failed are cancelled
    for (const req of lists.filter(({ cancelled }) => !cancelled)) {
      req.flush(req.request.url.endsWith('recent') ? recent : recent.length ? [bar] : []);
    }
    http.expectOne('/api/foods').flush([bar, oats]);
    // Not open yet, where the foods were loaded before
    fixture?.detectChanges();
  };
  const search = (value: string) => {
    picker.el('ion-searchbar')!.dispatchEvent(new CustomEvent('ionInput', { detail: { value } }));
    fixture.detectChanges();
  };

  const tab = (label: string) => {
    const chips = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.chip'));
    chips.find((chip) => chip.textContent!.trim() === label)!.click();
    fixture.detectChanges();
  };

  beforeEach(() => {
    let id = 0;
    recipe = jasmine.createSpyObj<PickedFoods>('recipe', ['add', 'takeBack', 'isFull']);
    recipe.add.and.callFake(() => id++);
    recipe.isFull.and.returnValue(false);
    TestBed.configureTestingModule({ providers: logProviders });
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    clearStoredSession();
  });

  it('lists the recent foods with their usual amount, the frequent ones and all', () => {
    open();
    expect(picker.el('ion-spinner')).toBeTruthy();
    answer();
    expect(names()).toEqual(['Oats']);
    expect(picker.text('.food-usual')).toBe('1 × Bowl (45.5 g) 168 kcal');
    tab('Frequent');
    expect(names()).toEqual(['Bar']);
    tab('All foods');
    expect(names()).toEqual(['Bar', 'Oats']);
  });

  it('starts with all foods when none was logged yet', () => {
    open();
    answer([]);
    expect(names()).toEqual(['Bar', 'Oats']);
  });

  it('adds with the row or its plus, stays open, counts, and takes the last one back', () => {
    open();
    answer();
    tab('All foods');
    expect(picker.el('.added-bar')).toBeNull();
    picker.click('.row-button');
    picker.click('.add-food');
    expect(recipe.add.calls.allArgs()).toEqual([[bar], [bar]]);
    expect(picker.text('.add-food')).toBe('×2');
    expect(picker.text('.added-text')).toBe('2 foods added 226 kcal');
    picker.click('.undo-add');
    expect(recipe.takeBack).toHaveBeenCalledOnceWith(1);
    expect(picker.text('.added-text')).toBe('1 food added 113 kcal');
    expect(dismiss).not.toHaveBeenCalled();
  });

  it('adds no more to a recipe that is full', () => {
    recipe.isFull.and.returnValue(true);
    open();
    answer();
    expect(picker.text('.full')).toBe('This recipe has as many foods as it can.');
    expect(picker.el<HTMLButtonElement>('.add-food')!.disabled).toBeTrue();
    expect(picker.el<HTMLButtonElement>('.row-button')!.disabled).toBeTrue();
  });

  it('searches all foods by name, and says when none matches', () => {
    open();
    answer();
    search(' BA');
    expect(names()).toEqual(['Bar']);
    search('rice');
    expect(picker.text('.no-foods')).toBe('No food with that name.');
  });

  it('shows the foods it already has while it asks for them again', () => {
    const foods = TestBed.inject(FoodsService);
    foods.load().subscribe();
    foods.loadRecent().subscribe();
    answer();
    open();
    expect(names()).toEqual(['Oats']);
    answer();
  });

  it('offers to try again when they could not be loaded', () => {
    open();
    http.expectOne('/api/foods').flush(null, SERVER_ERROR);
    fixture.detectChanges();
    picker.click('.load-failed ion-button');
    answer();
    expect(names()).toEqual(['Oats']);
  });

  it('closes for a new food, on Done, and when another user signs in', () => {
    open();
    answer();
    picker.click('.new-food');
    expect(dismiss.calls.mostRecent().args).toEqual([undefined, 'new-food']);
    picker.click('.done');
    expect(dismiss.calls.mostRecent().args).toEqual([undefined, 'cancel']);
    dismiss.calls.reset();
    TestBed.inject(AuthService).setSession(fakeToken({ id: 'u2' }), 'r2');
    fixture.detectChanges();
    expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'cancel');
    expect(names()).toEqual([]);
  });
});
