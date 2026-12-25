import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { LogEntry } from '../../core/food-log.service';
import { saveError } from '../../core/save-error';
import { pageDriver } from '../../shared/page.testing';
import { EntrySheetComponent } from './entry-sheet.component';
import { fakeEntry, fakeQuickAdd, fakeRecipeEntry, logProviders, putInModal, NO_CONTENT } from './log.testing';

describe('EntrySheetComponent', () => {
  let fixture: ComponentFixture<EntrySheetComponent>;
  let sheet: ReturnType<typeof pageDriver>;
  let http: HttpTestingController;
  let modal: HTMLIonModalElement;
  let dismiss: jasmine.Spy;

  const open = async (entry: LogEntry) => {
    fixture = TestBed.createComponent(EntrySheetComponent);
    Object.assign(fixture.componentInstance, { entry });
    ({ modal, dismiss } = putInModal(fixture));
    sheet = pageDriver(fixture);
    await sheet.settle();
  };
  const save = () => sheet.click('ion-button.btn-primary');
  const sent = (id = 'e1') => http.expectOne({ method: 'PATCH', url: `/api/log-entries/${id}` });
  const value = (name: string) => String(sheet.field(name)?.value ?? '');
  /** The error a screen reader reads with the field, which Ionic moves into it once loaded */
  const described = (name: string) => {
    const field = sheet.field(name)!;
    const id = (field.closest('[aria-describedby]') ?? field.querySelector('[aria-describedby]'))!.getAttribute('aria-describedby');
    return sheet.text(`#${id}`);
  };
  const errors = () =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.field-error')).map((el) => el.textContent!.trim());
  const chips = () =>
    Array.from<HTMLElement>((fixture.nativeElement as HTMLElement).querySelectorAll('.chip'));

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: logProviders });
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    clearStoredSession();
  });

  it('changes the grams of a food, previews its new values and closes once saved', async () => {
    await open(fakeEntry());
    expect(sheet.text('.sheet-title')).toBe('Oats');
    expect(sheet.field('amount')!.label).toBe('Amount (g)');
    expect(value('amount')).toBe('150');
    expect(value('time')).toBe('08:10');
    expect(sheet.text('.preview-kcal')).toBe('555 kcal');
    sheet.fill({ amount: '300' });
    expect(sheet.text('.preview-kcal')).toBe('About 1,110 kcal');
    expect(sheet.text('.preview .macros-shown')).toBe('P 39 F 21 C 180');
    save();
    const req = sent();
    expect(req.request.body).toEqual({ grams: 300 });
    expect(modal.canDismiss).toBeFalse();
    req.flush(fakeEntry({ grams: 300 }));
    expect(modal.canDismiss).toBeTrue();
    expect(dismiss).toHaveBeenCalledOnceWith(fakeEntry({ grams: 300 }), 'confirm');
  });

  it('sends only what changed, and nothing when nothing did', async () => {
    await open(fakeEntry());
    sheet.fill({ amount: '150.0' });
    save();
    expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'cancel');
    sheet.fill({ time: '09:45' });
    save();
    const req = sent();
    expect(req.request.body).toEqual({ time: '09:45' });
    req.flush(fakeEntry({ time: '09:45' }));
  });

  it('changes the count of a food logged by servings', async () => {
    await open(fakeEntry({ grams: 60, serving: { name: 'slice', grams: 30, count: 2 }, kcal: 150 }));
    expect(chips()).toEqual([]);
    expect(sheet.field('amount')!.label).toBe('Number of slice (30 g)');
    expect(value('amount')).toBe('2');
    sheet.fill({ amount: '0,5' });
    expect(sheet.text('.preview-kcal')).toBe('About 38 kcal');
    save();
    const req = sent();
    expect(req.request.body).toEqual({ servingCount: 0.5 });
    req.flush(fakeEntry());
  });

  it('changes a recipe by servings, and only by servings without a cooked weight', async () => {
    await open(fakeRecipeEntry());
    expect(chips()).toEqual([]);
    expect(sheet.field('amount')!.label).toBe('Servings');
    sheet.fill({ amount: '3' });
    expect(sheet.text('.preview-kcal')).toBe('About 1,110 kcal');
    save();
    const req = sent('r1');
    expect(req.request.body).toEqual({ servingCount: 3 });
    req.flush(fakeRecipeEntry());
  });

  it('changes a recipe with a cooked weight from servings to grams', async () => {
    await open(fakeRecipeEntry({ grams: 375, recipe: { servings: 4, cookedGrams: 1000, servingCount: 1.5 } }));
    expect(chips().map((chip) => chip.textContent!.trim())).toEqual(['Servings', 'Grams']);
    chips()[1].click();
    fixture.detectChanges();
    expect(value('amount')).toBe('375');
    chips()[0].click();
    fixture.detectChanges();
    expect(value('amount')).toBe('1.5');
    chips()[1].click();
    fixture.detectChanges();
    sheet.fill({ amount: '750' });
    expect(sheet.text('.preview-kcal')).toBe('About 1,110 kcal');
    save();
    const req = sent('r1');
    expect(req.request.body).toEqual({ grams: 750 });
    req.flush(fakeRecipeEntry());
  });

  it('changes all of a quick add', async () => {
    await open(fakeQuickAdd({ proteinG: null }));
    expect(['name', 'kcal', 'proteinG', 'fatG', 'carbsG'].map(value)).toEqual(['Lunch out', '555', '', '10.5', '90']);
    sheet.fill({ name: '  ', kcal: '600', proteinG: '30', fatG: '' });
    save();
    const req = sent('q1');
    expect(req.request.body).toEqual({ quickAdd: { name: null, kcal: 600, proteinG: 30, fatG: null, carbsG: 90 } });
    req.flush(fakeQuickAdd());
  });

  it("refuses what the API would, with the reason under the field", async () => {
    await open(fakeEntry());
    for (const [amount, reason] of [
      ['abc', 'Enter a number.'],
      ['1.25', 'Use at most 1 decimal place.'],
      ['0', 'Enter 0.1 to 10,000.'],
      ['10000.1', 'Enter 0.1 to 10,000.'],
    ]) {
      sheet.fill({ amount });
      expect(errors()).toEqual([reason]);
      expect(described('amount')).toBe(reason);
      expect(sheet.el('.preview-kcal')).toBeNull();
      save();
      sheet.submit();
    }
    // Nothing typed needs no reason
    sheet.fill({ amount: '' });
    expect(errors()).toEqual([]);
    save();
    sheet.fill({ amount: '100', time: '' });
    expect(errors()).toEqual(['Enter a time.']);
    expect(described('time')).toBe('Enter a time.');
    save();
    expect(dismiss).not.toHaveBeenCalled();
  });

  it('refuses servings that weigh more than an entry can', async () => {
    await open(fakeEntry({ grams: 600, serving: { name: 'pack', grams: 600, count: 1 } }));
    sheet.fill({ amount: '16.67' });
    expect(errors()).toEqual(['One entry is at most 10,000 g.']);
    sheet.fill({ amount: '16.66' });
    expect(errors()).toEqual([]);
  });

  it('refuses more of a recipe than an entry can hold', async () => {
    await open(fakeRecipeEntry({ kcal: 700, carbsG: 90, recipe: { servings: 4, cookedGrams: null, servingCount: 1 } }));
    sheet.fill({ amount: '11.2' });
    expect(errors()).toEqual(['One entry has at most 1,000 g of protein, fat or carbs.']);
    sheet.fill({ amount: '14.3' });
    expect(errors()).toEqual(['One entry is at most 10,000 kcal.']);
    save();
    sheet.fill({ amount: '11' });
    expect(errors()).toEqual([]);
  });

  it('keeps what was typed when saving failed, and can be closed again', async () => {
    await open(fakeEntry());
    sheet.fill({ amount: '200' });
    save();
    save();
    sent().error(new ProgressEvent('offline'));
    fixture.detectChanges();
    expect(errors()).toEqual([saveError({ status: 0 } as never)]);
    expect(value('amount')).toBe('200');
    expect(modal.canDismiss).toBeTrue();
    expect(dismiss).not.toHaveBeenCalled();
  });

  it('hands Delete to the page', async () => {
    await open(fakeEntry());
    sheet.click('.delete-entry');
    expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'delete');
  });

  it('closes when another user signs in', async () => {
    await open(fakeEntry());
    TestBed.inject(AuthService).setSession(fakeToken({ id: 'u2' }), 'r2');
    fixture.detectChanges();
    expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'cancel');
  });

  it('closes when the user signs out', async () => {
    await open(fakeEntry());
    const auth = TestBed.inject(AuthService);
    spyOn(auth as unknown as { openLogin: () => void }, 'openLogin');
    auth.logout();
    http.expectOne('/api/auth/logout').flush(null, NO_CONTENT);
    await Promise.resolve();
    fixture.detectChanges();
    expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'cancel');
  });
});
