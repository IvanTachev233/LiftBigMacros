import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { HttpTestingController } from '@angular/common/http/testing';
import { TODAY, expectEstimates, expectLoad, fakeEstimates, trendsProviders, weighIn } from '../pages/trends/trends.testing';
import { AuthService } from './auth.service';
import { clearStoredSession, fakeToken } from './auth.testing';
import { ExpenditureService } from './expenditure.service';
import { FoodImport, HistoryImport, ImportService, importError, unmarkedDays } from './import.service';
import { saveError } from './save-error';
import { WeighInsService } from './weigh-ins.service';

describe('ImportService', () => {
  let service: ImportService;
  let http: HttpTestingController;
  const file = new File(['made up'], 'export.xlsx');
  const counts = { added: 1, updated: 0, unchanged: 0, kept: 0, leftOut: [] };
  const imported: HistoryImport = { weighIns: counts, days: counts };

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 11, 25, 7, 0));
    TestBed.configureTestingModule({ providers: trendsProviders });
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(ImportService);
    TestBed.tick();
  });

  afterEach(() => {
    clearStoredSession();
    jasmine.clock().uninstall();
    http.verify();
  });

  it('sends the file, and then loads the weigh-ins and the expenditure again', () => {
    const [weighIns, expenditure] = [TestBed.inject(WeighInsService), TestBed.inject(ExpenditureService)];
    let answer: HistoryImport | undefined;
    service.history(file).subscribe((a) => (answer = a));
    const req = http.expectOne({ method: 'POST', url: '/api/imports/history' });
    const body = req.request.body as FormData;
    expect((body.get('file') as File).name).toBe('export.xlsx');
    expect(body.has('unmarkedDays')).toBeFalse();
    http.expectNone((other) => other.url.endsWith('/weigh-ins'));
    req.flush(imported, { status: 201, statusText: 'Created' });
    expect(answer).toEqual(imported);
    expectLoad(http).answer([weighIn(TODAY, 73)]);
    expectEstimates(http).answer(fakeEstimates(['UPDATING']));
    expect(weighIns.weighIns()).toEqual([weighIn(TODAY, 73)]);
    expect(expenditure.expenditure()?.days.length).toBe(1);
  });

  it('sends how the days without a mark count', () => {
    service.history(file, 'PARTLY_LOGGED').subscribe({ error: () => undefined });
    const req = http.expectOne('/api/imports/history');
    expect((req.request.body as FormData).get('unmarkedDays')).toBe('PARTLY_LOGGED');
    // Nothing was saved, so there is nothing to load
    req.flush({}, { status: 500, statusText: 'Internal Server Error' });
  });

  it('sends the foods', () => {
    const foods: FoodImport = { added: ['Oats'], weightFromIngredients: [], alreadyThere: [], leftOut: [] };
    let answer: FoodImport | undefined;
    service.foods(file).subscribe((a) => (answer = a));
    const req = http.expectOne({ method: 'POST', url: '/api/imports/foods' });
    expect(((req.request.body as FormData).get('file') as File).name).toBe('export.xlsx');
    req.flush(foods, { status: 201, statusText: 'Created' });
    expect(answer).toEqual(foods);
  });

  it('ends without an answer when someone else has signed in', () => {
    const answered = jasmine.createSpy('answered');
    service.history(file).subscribe({ next: answered, error: answered });
    service.foods(file).subscribe({ next: answered, error: answered });
    const [history, foods] = ['history', 'foods'].map((part) => http.expectOne(`/api/imports/${part}`));
    TestBed.inject(AuthService).setSession(fakeToken({ id: 'u2' }), 'r2');
    history.flush(imported);
    foods.flush({}, { status: 500, statusText: 'Internal Server Error' });
    expect(answered).not.toHaveBeenCalled();
  });

  describe('an error', () => {
    const refused = (error: unknown, status = 400) => new HttpErrorResponse({ status, error });

    it('has how many days have no mark, when that is what the API asks', () => {
      expect(unmarkedDays(refused({ code: 'UNMARKED_DAYS', days: 12, message: 'x' }))).toBe(12);
      expect(unmarkedDays(refused({ message: 'The file is no workbook.' }))).toBeNull();
      expect(unmarkedDays(refused(null, 0))).toBeNull();
    });

    it("is in the API's words when it refuses the file, else in the app's", () => {
      expect(importError(refused({ message: 'The file is no workbook.' }))).toBe('The file is no workbook.');
      for (const err of [refused(null, 0), refused({ message: 'Internal server error' }, 500), refused({ message: ['a'] })]) {
        expect(importError(err)).toBe(saveError(err));
      }
    });
  });
});
