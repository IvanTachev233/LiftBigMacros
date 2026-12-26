import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { saveError } from '../../core/save-error';
import { pageDriver } from '../../shared/page.testing';
import { trendsProviders } from '../trends/trends.testing';
import { ImportPage } from './import.page';

describe('ImportPage', () => {
  let fixture: ComponentFixture<ImportPage>;
  let page: ReturnType<typeof pageDriver>;
  let http: HttpTestingController;
  const created = { status: 201, statusText: 'Created' };
  const none = { added: 0, updated: 0, unchanged: 0, kept: 0, leftOut: [] };
  const file = (name = 'export.xlsx') => new File(['made up'], name);

  const texts = (selector: string) =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll(selector), (el) =>
      el.textContent!.replace(/\s+/g, ' ').trim(),
    );
  const button = (selector: string) => page.el<HTMLIonButtonElement>(selector)!;
  /** What the phone's own file chooser does */
  const choose = async (...files: File[]) => {
    const input = page.el<HTMLInputElement>('input[type="file"]')!;
    const picked = new DataTransfer();
    files.forEach((chosen) => picked.items.add(chosen));
    input.files = picked.files;
    input.dispatchEvent(new Event('change'));
    // Reading a file takes a moment that nothing waits for
    await new Promise((resolve) => setTimeout(resolve, 20));
    fixture.detectChanges();
  };
  const history = () => http.expectOne({ method: 'POST', url: '/api/imports/history' });
  const foods = () => http.expectOne({ method: 'POST', url: '/api/imports/foods' });
  const answerOf = (body: unknown) => (body as FormData).get('unmarkedDays');
  /** What an import makes the app load again */
  const reloads = () => http.match((req) => req.method === 'GET').length;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: trendsProviders });
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ImportPage);
    page = pageDriver(fixture);
    fixture.detectChanges();
  });

  afterEach(() => {
    clearStoredSession();
    http.verify();
  });

  describe('choosing the file', () => {
    it("opens the device's own chooser, and nothing can be imported before", () => {
      const input = page.el<HTMLInputElement>('input[type="file"]')!;
      const opened = spyOn(input, 'click');
      page.click('.choose-file');
      expect(opened).toHaveBeenCalledTimes(1);
      expect(page.text('.intro')).toContain('Bring your data in');
      expect(page.el('.import-history')).toBeNull();
      expect(page.el('.import-foods')).toBeNull();
    });

    // Android gives some files from a download or a cloud drive no better type
    it('takes a workbook, also one whose type the phone does not know', () => {
      const accepted = page.el('input[type="file"]')!.getAttribute('accept')!.split(',');
      expect(accepted).toContain('.xlsx');
      expect(accepted).toContain('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      expect(accepted).toContain('application/octet-stream');
    });

    it('shows its name, and then either part can be imported', async () => {
      await choose(file());
      expect(page.text('.file-name')).toBe('export.xlsx');
      expect(page.el('.intro')).toBeNull();
      expect(button('.import-history').disabled).toBeFalse();
      expect(button('.import-foods').disabled).toBeFalse();
      // So that the same file can be chosen again
      expect(page.el<HTMLInputElement>('input[type="file"]')!.value).toBe('');
    });

    it('keeps the file when the chooser is closed without one', async () => {
      await choose(file());
      await choose();
      expect(page.text('.file-name')).toBe('export.xlsx');
    });

    it('says when the file could not be read', async () => {
      const unreadable = file();
      spyOn(File.prototype, 'arrayBuffer').and.rejectWith(new DOMException('gone', 'NotReadableError'));
      await choose(unreadable);
      expect(page.text('.file-error')).toContain("couldn't be read");
      expect(page.el('.import-history')).toBeNull();
    });

    it('refuses one over the limit of the API', async () => {
      await choose(new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'big.xlsx'));
      expect(page.text('.file-error')).toBe('This file is too big: the most is 10 MB.');
      expect(page.el('.import-foods')).toBeNull();
    });
  });

  describe('the history', () => {
    beforeEach(() => choose(file()));

    it('shows what was done with the weigh-ins and the days, and what was left out and why', () => {
      page.click('.import-history');
      expect(page.el('.import-history ion-spinner')).toBeTruthy();
      for (const each of ['.choose-file', '.import-history', '.import-foods']) {
        expect(button(each).disabled).withContext(each).toBeTrue();
      }
      history().flush(
        {
          weighIns: { ...none, added: 1200, kept: 2, leftOut: [{ date: '2026-05-03', reason: 'Too heavy' }] },
          days: { ...none, updated: 4, unchanged: 300, leftOut: [{ date: '2026-05-04', reason: 'No calories' }] },
        },
        created,
      );
      fixture.detectChanges();
      expect(texts('.history-result tr')).toEqual([
        'Weigh-ins Days of food',
        'Added 1,200 0',
        'Updated 0 4',
        'Unchanged 0 300',
        'Kept as you entered them 2 0',
      ]);
      expect(texts('.history-result .left-out li')).toEqual([
        'Weigh-in, 3 May 2026 Too heavy',
        'Food, 4 May 2026 No calories',
      ]);
      expect(button('.import-history').disabled).toBeFalse();
      expect(reloads()).toBeGreaterThan(0);
    });

    for (const [choice, sent] of [
      ['.fully-logged', 'FULLY_LOGGED'],
      ['.partly-logged', 'PARTLY_LOGGED'],
    ]) {
      it(`asks how days without a mark count, and sends the file again with the answer ${sent}`, () => {
        page.click('.import-history');
        const first = history();
        expect(answerOf(first.request.body)).toBeNull();
        first.flush({ code: 'UNMARKED_DAYS', days: 12, message: 'x' }, { status: 400, statusText: 'Bad Request' });
        fixture.detectChanges();
        expect(page.text('.question')).toContain('12 days');
        expect(page.el('.history-error')).toBeNull();
        expect(page.el('.history-result')).toBeNull();
        page.click(choice);
        const second = history();
        expect(answerOf(second.request.body)).toBe(sent);
        expect(((second.request.body as FormData).get('file') as File).name).toBe('export.xlsx');
        second.flush({ weighIns: none, days: { ...none, added: 12 } }, created);
        fixture.detectChanges();
        expect(page.el('.question')).toBeNull();
        expect(page.el('.history-result')).toBeTruthy();
        expect(reloads()).toBeGreaterThan(0);
      });
    }

    it("shows the API's reason for refusing the file", () => {
      page.click('.import-history');
      history().flush({ message: 'This is the quick export.' }, { status: 400, statusText: 'Bad Request' });
      fixture.detectChanges();
      expect(page.text('.history-error')).toBe('This is the quick export.');
      expect(button('.import-history').disabled).toBeFalse();
    });

    it('says when there is no connection, and can be tried again', () => {
      page.click('.import-history');
      history().error(new ProgressEvent('offline'));
      fixture.detectChanges();
      expect(page.text('.history-error')).toBe(saveError({ status: 0 } as never));
      page.click('.import-history');
      expect(page.el('.history-error')).toBeNull();
      history().flush({ weighIns: none, days: none }, created);
      reloads();
    });

    it('forgets the result, the question and the error with another file', async () => {
      page.click('.import-history');
      history().flush({ code: 'UNMARKED_DAYS', days: 1 }, { status: 400, statusText: 'Bad Request' });
      fixture.detectChanges();
      expect(page.text('.question')).toContain('1 day ');
      await choose(file('newer.xlsx'));
      expect(page.el('.question')).toBeNull();
      expect(page.text('.file-name')).toBe('newer.xlsx');
    });
  });

  describe('the foods', () => {
    beforeEach(() => choose(file()));

    it('shows how many were added, which to check, and which were left out and why', () => {
      page.click('.import-foods');
      foods().flush(
        {
          added: ['Oats', 'Stew'],
          weightFromIngredients: ['Stew'],
          alreadyThere: ['Bread'],
          leftOut: [{ name: 'Soup', reason: 'The export has no weight for it' }],
        },
        created,
      );
      fixture.detectChanges();
      expect(page.text('.foods-counts')).toBe('2 added, 1 already there, 1 left out');
      expect(texts('.unweighed li')).toEqual(['Stew']);
      expect(texts('.foods-result .left-out li')).toEqual(['Soup The export has no weight for it']);
      expect(page.el('.history-result')).toBeNull();
    });

    it('has no lists when there is nothing to list', () => {
      page.click('.import-foods');
      foods().flush({ added: ['Oats'], weightFromIngredients: [], alreadyThere: [], leftOut: [] }, created);
      fixture.detectChanges();
      expect(page.text('.foods-counts')).toBe('1 added, 0 already there, 0 left out');
      expect(page.el('.unweighed')).toBeNull();
      expect(page.el('.left-out')).toBeNull();
    });

    it("shows the API's reason for refusing the file", () => {
      page.click('.import-foods');
      foods().flush({ message: 'The file has no "Custom Foods" sheet.' }, { status: 400, statusText: 'Bad Request' });
      fixture.detectChanges();
      expect(page.text('.foods-error')).toBe('The file has no "Custom Foods" sheet.');
      expect(page.el('.history-error')).toBeNull();
    });
  });

  it('shows nothing of it to someone else who signs in', async () => {
    await choose(file());
    page.click('.import-foods');
    foods().flush({ added: ['Oats'], weightFromIngredients: [], alreadyThere: [], leftOut: [] }, created);
    fixture.detectChanges();
    TestBed.inject(AuthService).setSession(fakeToken({ id: 'u2' }), 'r2');
    fixture.detectChanges();
    expect(page.el('.file-name')).toBeNull();
    expect(page.el('.foods-result')).toBeNull();
    expect(page.el('.import-foods')).toBeNull();
  });
});
