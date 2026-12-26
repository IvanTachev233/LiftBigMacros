import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { ExportFileService } from '../../core/export-file.service';
import { localDay } from '../../core/local-date';
import { pageDriver } from '../../shared/page.testing';
import { ExportPage } from './export.page';
import { moreProviders } from './more.testing';

describe('ExportPage', () => {
  let page: ReturnType<typeof pageDriver>;
  let http: HttpTestingController;
  let give: jasmine.Spy;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: moreProviders });
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    http = TestBed.inject(HttpTestingController);
    give = spyOn(TestBed.inject(ExportFileService), 'give').and.resolveTo();
    page = pageDriver(TestBed.createComponent(ExportPage));
    await page.settle();
  });

  afterEach(() => {
    http.verify();
    clearStoredSession();
  });

  const button = () => page.el<HTMLIonButtonElement>('ion-button.btn-primary')!;
  const send = () => {
    page.click('ion-button.btn-primary');
    return http.expectOne('/api/users/me/export');
  };

  it('gives the user the file as the API sent it, named after today', async () => {
    expect(button().textContent!.trim()).toBe('Export data');
    // Not as the app would write it: the spaces stay
    send().flush('{ "format": 1 }');
    await page.settle();
    expect(give).toHaveBeenCalledOnceWith(`liftbig-macros-${localDay()}.json`, '{ "format": 1 }');
    expect(page.el('.field-error')).toBeNull();
    expect(button().disabled).toBeFalse();
  });

  it('is asked for once at a time', async () => {
    const req = send();
    expect(button().disabled).toBeTrue();
    expect(button().querySelector('ion-spinner')).not.toBeNull();
    page.click('ion-button.btn-primary');
    http.expectNone('/api/users/me/export');
    req.flush('{}');
    await page.settle();
    expect(button().disabled).toBeFalse();
  });

  it('says when there is no connection, and clears that on a retry', async () => {
    send().error(new ProgressEvent('offline'));
    await page.settle();
    expect(page.text('.field-error')).toBe("This couldn't be loaded. Check your internet and try again.");
    expect(page.el('.field-error')!.getAttribute('role')).toBe('alert');
    expect(give).not.toHaveBeenCalled();
    const retry = send();
    expect(page.el('.field-error')).toBeNull();
    retry.flush('{}');
    await page.settle();
  });

  it("says when the file couldn't be made", async () => {
    give.and.rejectWith(new Error('No space left'));
    send().flush('{}');
    await page.settle();
    expect(page.text('.field-error')).toBe("The file couldn't be saved. Please try again.");
  });

  it('gives nothing to someone who signed in meanwhile', async () => {
    const req = send();
    TestBed.inject(AuthService).setSession(fakeToken({ id: 'u2' }), 'r2');
    req.flush('{}');
    await page.settle();
    expect(give).not.toHaveBeenCalled();
  });
});
