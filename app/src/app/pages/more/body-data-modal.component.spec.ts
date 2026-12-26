import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { BodyDataService } from '../../core/body-data.service';
import { BODY_DATA, BODY_DATA_URL, expectBodyData } from '../../core/body-data.testing';
import { saveError } from '../../core/save-error';
import { pageDriver } from '../../shared/page.testing';
import { logProviders, putInModal } from '../log/log.testing';
import { BodyDataModalComponent } from './body-data-modal.component';

describe('BodyDataModalComponent', () => {
  let fixture: ComponentFixture<BodyDataModalComponent>;
  let modal: ReturnType<typeof pageDriver>;
  let http: HttpTestingController;
  let dismiss: jasmine.Spy;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: logProviders });
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    TestBed.inject(BodyDataService).load().subscribe();
    expectBodyData(http).flush(BODY_DATA);
    fixture = TestBed.createComponent(BodyDataModalComponent);
    ({ dismiss } = putInModal(fixture));
    modal = pageDriver(fixture);
    await modal.settle();
  });

  afterEach(() => {
    http.verify();
    clearStoredSession();
  });

  const chosen = () =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('[aria-checked="true"]'), (chip) =>
      chip.textContent?.trim(),
    );
  const save = () => modal.click('ion-button.btn-primary');

  it('opens with what is saved', () => {
    expect(chosen()).toEqual(['Female', 'Lightly active']);
    expect(modal.field('yearOfBirth')!.value).toBe('1986');
    expect(modal.field('heightCm')!.value).toBe('165.5');
  });

  it('closes without saving', () => {
    modal.fill({ heightCm: '166' });
    modal.click('.cancel');
    expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'cancel');
    expect(TestBed.inject(BodyDataService).bodyData()).toEqual(BODY_DATA);
  });

  it('saves all four with the change, and closes', () => {
    modal.fill({ heightCm: '166' });
    save();
    const req = expectBodyData(http, 'PUT');
    expect(req.request.body).toEqual({ ...BODY_DATA, heightCm: 166 });
    req.flush({ ...BODY_DATA, heightCm: 166 });
    expect(dismiss.calls.mostRecent().args[1]).toBe('confirm');
    expect(TestBed.inject(BodyDataService).bodyData()?.heightCm).toBe(166);
  });

  it("shows a limit's message and sends nothing", () => {
    modal.fill({ heightCm: '251' });
    save();
    expect(modal.text('.field-error')).toBe('Enter 100 to 250 cm.');
    http.expectNone(BODY_DATA_URL);
    expect(dismiss).not.toHaveBeenCalled();
  });

  it('stays open with what was typed when saving fails, and says why', () => {
    modal.fill({ heightCm: '166' });
    save();
    expectBodyData(http, 'PUT').error(new ProgressEvent('offline'));
    fixture.detectChanges();
    expect(modal.text('.save-error')).toBe(saveError({ status: 0 } as never));
    expect(modal.field('heightCm')!.value).toBe('166');
    expect(dismiss).not.toHaveBeenCalled();
    expect(TestBed.inject(BodyDataService).bodyData()).toEqual(BODY_DATA);
  });
});
