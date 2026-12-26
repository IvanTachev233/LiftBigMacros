import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { NavController } from '@ionic/angular';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { BodyDataService } from '../../core/body-data.service';
import { BODY_DATA, BODY_DATA_URL, NO_BODY_DATA, expectBodyData } from '../../core/body-data.testing';
import { saveError } from '../../core/save-error';
import { pageDriver } from '../../shared/page.testing';
import { BodyDataPage } from './body-data.page';
import { moreProviders } from './more.testing';

describe('BodyDataPage', () => {
  let fixture: ComponentFixture<BodyDataPage>;
  let page: ReturnType<typeof pageDriver>;
  let http: HttpTestingController;
  let navigateBack: jasmine.Spy;
  let navigateRoot: jasmine.Spy;

  /** The guard loads them before the page opens */
  const create = async (answer: () => void = () => expectBodyData(http).flush(BODY_DATA)) => {
    TestBed.inject(BodyDataService).load().subscribe();
    answer();
    fixture = TestBed.createComponent(BodyDataPage);
    page = pageDriver(fixture);
    await page.settle();
  };
  const chosen = () =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('[aria-checked="true"]'), (chip) =>
      chip.textContent?.trim(),
    );
  const saveIsOff = () => page.el<HTMLIonButtonElement>('.save')!.disabled;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: moreProviders });
    navigateBack = spyOn(TestBed.inject(NavController), 'navigateBack').and.resolveTo(true);
    navigateRoot = spyOn(TestBed.inject(NavController), 'navigateRoot').and.resolveTo(true);
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
  });

  afterEach(() => {
    http.verify();
    clearStoredSession();
  });

  it('opens with what is saved, and says what a change does', async () => {
    await create();
    expect(chosen()).toEqual(['Female', 'Lightly active']);
    expect(page.field('yearOfBirth')!.value).toBe('1986');
    expect(page.field('heightCm')!.value).toBe('165.5');
    expect(page.text('.changes-past')).toContain('also changes your past estimates');
  });

  it('saves all four with the change, and goes back to More', async () => {
    await create();
    page.fill({ heightCm: '166' });
    page.click('.save');
    const req = expectBodyData(http, 'PUT');
    expect(req.request.body).toEqual({ ...BODY_DATA, heightCm: 166 });
    page.click('.save');
    req.flush({ ...BODY_DATA, heightCm: 166 });
    expect(navigateBack).toHaveBeenCalledOnceWith('/more');
    expect(TestBed.inject(BodyDataService).bodyData()?.heightCm).toBe(166);
  });

  it('can be saved only while all four are valid, and Enter says what is wrong', async () => {
    await create();
    expect(saveIsOff()).toBeFalse();
    page.fill({ heightCm: '251' });
    expect(saveIsOff()).toBeTrue();
    page.submit();
    expect(page.text('.field-error')).toBe('Enter 100 to 250 cm.');
    http.expectNone(BODY_DATA_URL);
    page.fill({ heightCm: '250' });
    expect(saveIsOff()).toBeFalse();
  });

  it('stays with what was typed when saving fails, and says why', async () => {
    await create();
    page.fill({ heightCm: '166' });
    page.click('.save');
    expectBodyData(http, 'PUT').error(new ProgressEvent('offline'));
    fixture.detectChanges();
    expect(page.text('.save-error')).toBe(saveError({ status: 0 } as never));
    expect(page.field('heightCm')!.value).toBe('166');
    expect(navigateBack).not.toHaveBeenCalled();
    expect(TestBed.inject(BodyDataService).bodyData()).toEqual(BODY_DATA);
  });

  it('says when it could not be loaded, and tries again', async () => {
    await create(() => expectBodyData(http).error(new ProgressEvent('offline')));
    expect(page.text('[role="alert"]')).toContain("couldn't be loaded");
    expect(page.el('ion-footer')).toBeNull();
    page.click('.try-again');
    expectBodyData(http).flush(BODY_DATA);
    fixture.detectChanges();
    expect(chosen()).toEqual(['Female', 'Lightly active']);
  });

  it('opens the setup screen when trying again finds none', async () => {
    await create(() => expectBodyData(http).error(new ProgressEvent('offline')));
    page.click('.try-again');
    expectBodyData(http).flush({}, NO_BODY_DATA);
    expect(navigateRoot).toHaveBeenCalledOnceWith('/setup');
  });

  it('is left when someone else signs in', async () => {
    await create();
    TestBed.inject(AuthService).setSession(fakeToken({ id: 'u2', email: 'sam@example.com' }), 'r2');
    fixture.detectChanges();
    expect(navigateRoot).toHaveBeenCalledOnceWith('/dashboard');
  });
});
