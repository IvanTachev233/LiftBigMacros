import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { HttpTestingController } from '@angular/common/http/testing';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { pageDriver } from '../../shared/page.testing';
import { recipeFrom } from '../library/recipe.testing';
import { AmountSheetComponent } from './amount-sheet.component';
import { DateSheetComponent } from './date-sheet.component';
import { fakeEntry, fakeFood, fakeQuickAdd, fakeRecipeEntry, logProviders, putInModal } from './log.testing';
import { QuickAddSheetComponent } from './quick-add-sheet.component';

describe('The sheets of the add flow and the date picker', () => {
  let fixture: ComponentFixture<unknown>;
  let sheet: ReturnType<typeof pageDriver>;
  let http: HttpTestingController;
  let dismiss: jasmine.Spy;
  const at = { date: '2026-12-25', time: '08:05' };

  const open = async (component: Type<unknown>, props: object) => {
    fixture = TestBed.createComponent(component);
    Object.assign(fixture.componentInstance as object, props);
    ({ dismiss } = putInModal(fixture));
    sheet = pageDriver(fixture);
    await sheet.settle();
  };
  const chips = () =>
    Array.from<HTMLElement>((fixture.nativeElement as HTMLElement).querySelectorAll('.chip'));
  const errors = () =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.field-error')).map((el) => el.textContent!.trim());
  const primary = () => sheet.el<HTMLIonButtonElement>('ion-button.btn-primary')!;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: logProviders });
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    clearStoredSession();
  });

  describe('AmountSheetComponent', () => {
    const bread = fakeFood('f1', 'Bread', [
      { name: 'slice', grams: 40 },
      { name: 'loaf', grams: 800 },
    ]);
    const url = '/api/log-entries/food';

    it('starts with the usual amount and previews exactly what will be stored', async () => {
      await open(AmountSheetComponent, { food: bread, ...at });
      expect(chips().map((chip) => chip.textContent!.trim())).toEqual(['slice (40 g)', 'loaf (800 g)', 'Grams']);
      expect(sheet.field('amount')!.value).toBe('1');
      sheet.fill({ amount: '1.5' });
      expect(sheet.text('.preview-kcal')).toBe('222 kcal');
      expect(sheet.text('.preview .macros-shown')).toBe('P 7.8 F 4.2 C 36');
      sheet.submit();
      const req = http.expectOne(url);
      expect(req.request.body).toEqual({ ...at, foodId: 'f1', servingId: 'f1-s1', servingCount: 1.5 });
      req.flush(fakeEntry());
      expect(dismiss).toHaveBeenCalledOnceWith(fakeEntry(), 'confirm');
    });

    it('takes the weight along to grams', async () => {
      await open(AmountSheetComponent, { food: bread, ...at });
      sheet.fill({ amount: '2' });
      chips()[2].click();
      fixture.detectChanges();
      expect(sheet.field('amount')!.value).toBe('80');
      primary().click();
      const req = http.expectOne(url);
      expect(req.request.body).toEqual({ ...at, foodId: 'f1', grams: 80 });
      req.flush(fakeEntry());
    });

    it('takes the weight along from grams to servings', async () => {
      await open(AmountSheetComponent, { food: bread, ...at });
      chips()[2].click();
      fixture.detectChanges();
      sheet.fill({ amount: '100' });
      chips()[0].click();
      fixture.detectChanges();
      expect(sheet.field('amount')!.value).toBe('2.5');
      chips()[1].click();
      fixture.detectChanges();
      expect(sheet.field('amount')!.value).toBe('0.13');
    });

    it('has only grams for a food without servings', async () => {
      await open(AmountSheetComponent, { food: fakeFood('f2', 'Oats'), ...at });
      expect(chips()).toEqual([]);
      expect(sheet.field('amount')!.value).toBe('100');
    });

    it('logs the copy of a product, which it makes only on adding', async () => {
      const copy = jasmine.createSpy('copy').and.returnValue(of(fakeFood('c1', 'Millstone Rolls')));
      const { per100g, servings } = fakeFood('', 'Rolls');
      await open(AmountSheetComponent, { food: { name: 'Rolls', per100g, servings }, copy, ...at });
      expect(sheet.text('.sheet-title')).toBe('Rolls');
      sheet.fill({ amount: '60' });
      expect(sheet.text('.preview-kcal')).toBe('222 kcal');
      expect(copy).not.toHaveBeenCalled();
      sheet.submit();
      expect(copy).toHaveBeenCalledTimes(1);
      const req = http.expectOne(url);
      expect(req.request.body).toEqual({ ...at, foodId: 'c1', grams: 60 });
      req.flush(fakeEntry());
      expect(dismiss).toHaveBeenCalledOnceWith(fakeEntry(), 'confirm');
    });
  });

  describe('AmountSheetComponent, for a recipe', () => {
    const url = '/api/log-entries/recipe';
    const oats = fakeFood('f2', 'Oats');
    // 1,110 kcal, 39 g protein, 21 g fat and 180 g carbs
    const stew = recipeFrom('r1', { name: 'Stew', servings: 7, cookedGrams: 900, of: [[oats, 300]] });

    it('logs servings, and previews exactly what will be stored', async () => {
      await open(AmountSheetComponent, { recipe: stew, ...at });
      expect(sheet.text('.sheet-title')).toBe('Stew');
      expect(chips().map((chip) => chip.textContent!.trim())).toEqual(['Servings', 'Grams']);
      expect(sheet.field('amount')!.value).toBe('1');
      expect(sheet.text('.preview .macros-shown')).toBe('P 5.6 F 3 C 25.7');
      // From the whole recipe: seven times a rounded serving would be P 39.2 and C 179.9
      sheet.fill({ amount: '7' });
      expect(sheet.text('.preview-kcal')).toBe('1,110 kcal');
      expect(sheet.text('.preview .macros-shown')).toBe('P 39 F 21 C 180');
      sheet.fill({ amount: '1.25' });
      sheet.submit();
      const req = http.expectOne(url);
      expect(req.request.body).toEqual({ ...at, recipeId: 'r1', servingCount: 1.25 });
      req.flush(fakeRecipeEntry());
      expect(dismiss).toHaveBeenCalledOnceWith(fakeRecipeEntry(), 'confirm');
    });

    it('logs a cooked weight, and takes the weight along to it', async () => {
      await open(AmountSheetComponent, { recipe: stew, ...at });
      sheet.fill({ amount: '3.5' });
      chips()[1].click();
      fixture.detectChanges();
      expect(sheet.field('amount')!.value).toBe('450');
      sheet.fill({ amount: '250.5' });
      expect(sheet.text('.preview-kcal')).toBe('309 kcal');
      expect(sheet.text('.preview .macros-shown')).toBe('P 10.9 F 5.8 C 50.1');
      primary().click();
      const req = http.expectOne(url);
      expect(req.request.body).toEqual({ ...at, recipeId: 'r1', grams: 250.5 });
      req.flush(fakeRecipeEntry());
    });

    it('has only servings for a recipe that was never weighed', async () => {
      await open(AmountSheetComponent, { recipe: { ...stew, cookedGrams: null, per100g: null }, ...at });
      expect(chips()).toEqual([]);
      sheet.fill({ amount: '0.5' });
      primary().click();
      const req = http.expectOne(url);
      expect(req.request.body).toEqual({ ...at, recipeId: 'r1', servingCount: 0.5 });
      req.flush(fakeRecipeEntry());
    });

    it('refuses more than one entry can hold, with the reason', async () => {
      const rich = { ...oats, per100g: { kcal: 600, proteinG: 30, fatG: 40, carbsG: 30 } };
      const feast = recipeFrom('r2', { name: 'Feast', servings: 1, cookedGrams: 9000, of: [[rich, 1600]] });
      await open(AmountSheetComponent, { recipe: feast, ...at });
      expect(errors()).toEqual([]);
      sheet.fill({ amount: '1.1' });
      expect(errors()).toEqual(['One entry is at most 10,000 kcal.']);
      expect(primary().disabled).toBeTrue();
      sheet.submit();
      http.expectNone(url);
      sheet.fill({ amount: '2' });
      expect(errors()).toEqual(['One entry is at most 10,000 g.']);
    });
  });

  describe('QuickAddSheetComponent', () => {
    const url = '/api/log-entries/quick-add';

    it('needs only calories', async () => {
      await open(QuickAddSheetComponent, at);
      expect(primary().disabled).toBeTrue();
      sheet.fill({ kcal: '350' });
      expect(primary().disabled).toBeFalse();
      primary().click();
      const req = http.expectOne(url);
      expect(req.request.body).toEqual({ ...at, name: null, kcal: 350, proteinG: null, fatG: null, carbsG: null });
      req.flush(fakeQuickAdd());
      expect(dismiss).toHaveBeenCalledOnceWith(fakeQuickAdd(), 'confirm');
    });

    it("refuses what the API would, with the reason under each field", async () => {
      await open(QuickAddSheetComponent, at);
      sheet.fill({ name: 'x'.repeat(101), kcal: '10001', proteinG: '1,000', fatG: '1000.1', carbsG: 'a' });
      expect(errors()).toEqual([
        'Enter 0 to 10,000.',
        'Use at most 100 characters.',
        'Use at most 1 decimal place.',
        'Enter 0 to 1,000.',
        'Enter a number.',
      ]);
      expect(primary().disabled).toBeTrue();
      const fat = sheet.field('fatG')!;
      // Ionic, when an earlier spec has loaded it, moves the attribute to the input inside
      const described = fat.closest('[aria-describedby]') ?? fat.querySelector('[aria-describedby]');
      expect(sheet.text(`#${described!.getAttribute('aria-describedby')}`)).toBe('Enter 0 to 1,000.');
    });

    it('keeps what was typed when saving failed', async () => {
      await open(QuickAddSheetComponent, at);
      sheet.fill({ kcal: '350', name: 'Lunch out' });
      primary().click();
      http.expectOne(url).error(new ProgressEvent('offline'));
      fixture.detectChanges();
      expect(errors().length).toBe(1);
      expect(sheet.field('name')!.value).toBe('Lunch out');
    });
  });

  describe('DateSheetComponent', () => {
    const choose = (value: string) =>
      sheet.el('ion-datetime')!.dispatchEvent(new CustomEvent('ionChange', { detail: { value } }));

    it('closes with the date that is tapped', async () => {
      await open(DateSheetComponent, { date: '2026-12-25' });
      const picker = sheet.el<HTMLIonDatetimeElement>('ion-datetime')!;
      expect([picker.min, picker.max, picker.firstDayOfWeek]).toEqual(['1900-01-01', '2199-12-31', 1]);
      choose('2025-02-28');
      expect(dismiss).toHaveBeenCalledOnceWith('2025-02-28', 'confirm');
    });

    it('stays open while the month and year are chosen', async () => {
      await open(DateSheetComponent, { date: '2026-12-25' });
      sheet.el('ion-datetime')!.classList.add('month-year-picker-open');
      choose('2025-12-25');
      expect(dismiss).not.toHaveBeenCalled();
    });

    it('has a shortcut to today', async () => {
      await open(DateSheetComponent, { date: '2025-02-28' });
      jasmine.clock().withMock(() => {
        // Already the next day in UTC, or still the day before, for most of the world
        for (const [hour, minute] of [[0, 5], [23, 55]]) {
          jasmine.clock().mockDate(new Date(2026, 11, 25, hour, minute));
          primary().click();
          expect(dismiss.calls.mostRecent().args).toEqual(['2026-12-25', 'confirm']);
        }
      });
    });
  });
});
