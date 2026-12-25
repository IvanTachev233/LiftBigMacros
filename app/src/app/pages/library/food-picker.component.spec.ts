import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { FoodsService } from '../../core/foods.service';
import { pageDriver } from '../../shared/page.testing';
import { SERVER_ERROR, logProviders, putInModal } from '../log/log.testing';
import { FoodPickerComponent } from './food-picker.component';
import { BAR, OATS, foodFrom } from './food.testing';

describe('FoodPickerComponent', () => {
  let fixture: ComponentFixture<FoodPickerComponent>;
  let picker: ReturnType<typeof pageDriver>;
  let http: HttpTestingController;
  let dismiss: jasmine.Spy;
  const [bar, oats] = [foodFrom('f1', BAR), foodFrom('f2', OATS)];

  const names = () =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.food-name')).map((el) => el.textContent!.trim());
  const open = () => {
    fixture = TestBed.createComponent(FoodPickerComponent);
    ({ dismiss } = putInModal(fixture));
    picker = pageDriver(fixture);
    fixture.detectChanges();
  };
  const answer = () => {
    http.expectOne('/api/foods').flush([bar, oats]);
    fixture.detectChanges();
  };
  const search = (value: string) => {
    picker.el('ion-searchbar')!.dispatchEvent(new CustomEvent('ionInput', { detail: { value } }));
    fixture.detectChanges();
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

  it('lists the foods with their calories, and closes with the one that is tapped', () => {
    open();
    expect(picker.el('ion-spinner')).toBeTruthy();
    answer();
    expect(names()).toEqual(['Bar', 'Oats']);
    expect(picker.text('.food-kcal')).toBe('377 kcal per 100 g');
    picker.click('.row-button');
    expect(dismiss).toHaveBeenCalledOnceWith(bar, 'confirm');
  });

  it('searches by name, and says when none matches', () => {
    open();
    answer();
    search(' OA');
    expect(names()).toEqual(['Oats']);
    search('rice');
    expect(picker.text('.no-foods')).toBe('No foods match.');
  });

  it('shows the foods it already has while it asks for them again', () => {
    TestBed.inject(FoodsService).load().subscribe();
    http.expectOne('/api/foods').flush([oats]);
    open();
    expect(names()).toEqual(['Oats']);
    answer();
    expect(names()).toEqual(['Bar', 'Oats']);
  });

  it('offers to try again when they could not be loaded', () => {
    open();
    http.expectOne('/api/foods').flush(null, SERVER_ERROR);
    fixture.detectChanges();
    picker.click('.load-failed ion-button');
    answer();
    expect(names()).toEqual(['Bar', 'Oats']);
  });

  it('closes for a new food, on Cancel, and when another user signs in', () => {
    open();
    answer();
    picker.click('.new-food');
    expect(dismiss.calls.mostRecent().args).toEqual([undefined, 'new-food']);
    picker.click('.cancel');
    expect(dismiss.calls.mostRecent().args).toEqual([undefined, 'cancel']);
    dismiss.calls.reset();
    TestBed.inject(AuthService).setSession(fakeToken({ id: 'u2' }), 'r2');
    fixture.detectChanges();
    expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'cancel');
    expect(names()).toEqual([]);
  });
});
