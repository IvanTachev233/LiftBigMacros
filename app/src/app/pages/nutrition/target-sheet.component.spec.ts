import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { NutrientTargetValue, NutrientTargetsService } from '../../core/nutrient-targets.service';
import { foodValue } from '../../core/nutrients';
import { saveError } from '../../core/save-error';
import { pageDriver } from '../../shared/page.testing';
import { SERVER_ERROR, putInModal } from '../log/log.testing';
import { trendsProviders } from '../trends/trends.testing';
import { answerTargets, nutrientTarget } from './nutrition.testing';
import { TargetSheetComponent } from './target-sheet.component';

const URL = '/api/nutrient-targets/ironMg';

describe('TargetSheetComponent', () => {
  let fixture: ComponentFixture<TargetSheetComponent>;
  let page: ReturnType<typeof pageDriver>;
  let http: HttpTestingController;
  let dismiss: jasmine.Spy;

  const byDefault: NutrientTargetValue = { kind: 'MIN', amount: 14 };
  const create = (target: NutrientTargetValue = { kind: 'MIN', amount: 18 }) => {
    TestBed.inject(NutrientTargetsService).refresh();
    answerTargets(http, nutrientTarget('ironMg', target, byDefault), nutrientTarget('fibreG'));
    fixture = TestBed.createComponent(TargetSheetComponent);
    fixture.componentInstance.value = foodValue('ironMg')!;
    fixture.componentInstance.target = nutrientTarget('ironMg', target, byDefault);
    page = pageDriver(fixture);
    ({ dismiss } = putInModal(fixture));
    fixture.detectChanges();
  };
  const chips = () => Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[role="radio"]'));
  const choose = (label: string) => {
    chips().find((chip) => chip.textContent!.trim() === label)!.click();
    fixture.detectChanges();
  };
  const chosen = () => chips().find((chip) => chip.getAttribute('aria-checked') === 'true')?.textContent?.trim();
  const save = () => page.el<HTMLIonButtonElement>('app-bottom-sheet ion-button.btn-primary')!;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: trendsProviders });
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    clearStoredSession();
    http.verify();
  });

  it('starts with the target there is, and shows the default', () => {
    create();
    expect(chosen()).toBe('Reach at least');
    expect(page.field('amount')!.value).toBe('18');
    expect(page.text('.default')).toContain('Default: reach at least 14 mg');
  });

  it('saves a kind and an amount, which the other pages then have', () => {
    create();
    choose('Stay below');
    page.fill({ amount: '20,5' });
    save().click();
    const req = http.expectOne({ method: 'PUT', url: URL });
    expect(req.request.body).toEqual({ kind: 'MAX', amount: 20.5 });
    const saved = nutrientTarget('ironMg', { kind: 'MAX', amount: 20.5 }, byDefault);
    req.flush(saved);
    expect(dismiss).toHaveBeenCalledTimes(1);
    const targets = TestBed.inject(NutrientTargetsService);
    expect(targets.of('ironMg')).toEqual(saved);
    expect(targets.of('fibreG')?.amount).toBe(30);
  });

  it('needs no amount without a target', () => {
    create();
    choose('No target');
    page.fill({ amount: '' });
    expect(page.field('amount')!.disabled).toBeTrue();
    save().click();
    const req = http.expectOne({ method: 'PUT', url: URL });
    expect(req.request.body).toEqual({ kind: 'NONE', amount: null });
    req.flush(nutrientTarget('ironMg', { kind: 'NONE', amount: null }, byDefault));
  });

  it('fills in the default on Reset, to be saved', () => {
    create({ kind: 'NONE', amount: null });
    page.click('.reset');
    expect(chosen()).toBe('Reach at least');
    expect(page.field('amount')!.value).toBe('14');
  });

  for (const [typed, problem] of [
    ['0', 'Enter more than 0, or choose No target.'],
    ['1.2345', 'Use at most 3 decimal places.'],
    ['100001', 'Enter at most 100,000.'],
    ['ten', 'Enter a number.'],
  ]) {
    it(`can't save ${typed}, and says why`, () => {
      create();
      page.fill({ amount: typed });
      expect(page.text('#amount-error')).toBe(problem);
      expect(save().disabled).toBeTrue();
      page.submit();
      expect(dismiss).not.toHaveBeenCalled();
    });
  }

  it('waits for an amount without complaining', () => {
    create();
    page.fill({ amount: '' });
    expect(page.el('#amount-error')?.textContent?.trim() ?? '').toBe('');
    expect(save().disabled).toBeTrue();
  });

  it('stays open with what was typed when it could not be saved', () => {
    create();
    page.fill({ amount: '16' });
    page.submit();
    http.expectOne({ method: 'PUT', url: URL }).flush({}, SERVER_ERROR);
    fixture.detectChanges();
    expect(page.text('.save-error')).toBe(saveError({ status: 500 } as never));
    expect(page.field('amount')!.value).toBe('16');
    expect(dismiss).not.toHaveBeenCalled();
  });
});
