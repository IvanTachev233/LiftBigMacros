import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { NavController } from '@ionic/angular';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { BODY_DATA, BODY_DATA_URL, expectBodyData } from '../../core/body-data.testing';
import { saveError } from '../../core/save-error';
import { pageDriver } from '../../shared/page.testing';
import { SetupPage } from './setup.page';

describe('SetupPage', () => {
  let http: HttpTestingController;
  let auth: AuthService;
  let openDashboard: jasmine.Spy;
  let page: ReturnType<typeof pageDriver> & {
    choose: (label: string) => void;
    leave: (name: string) => void;
    fillAll: () => void;
    errors: () => (string | undefined)[];
  };
  let focused: string[];
  const thisYear = new Date().getUTCFullYear();

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
    auth.setSession(fakeToken(), 'r1');
    openDashboard = spyOn(auth, 'openDashboard').and.resolveTo(true);
    const fixture = TestBed.createComponent(SetupPage);
    const driver = pageDriver(fixture);
    const all = (selector: string) =>
      Array.from<HTMLElement>((fixture.nativeElement as HTMLElement).querySelectorAll(selector));
    const choose = (label: string) => {
      all('[role="radio"]').find((chip) => chip.textContent?.trim() === label)!.click();
      fixture.detectChanges();
    };
    page = {
      ...driver,
      choose,
      leave: (name) => {
        driver.field(name)!.dispatchEvent(new CustomEvent('ionBlur', { bubbles: true }));
        fixture.detectChanges();
      },
      fillAll: () => {
        choose('Female');
        driver.fill({ yearOfBirth: '1986', heightCm: '165,5' });
        choose('Lightly active');
      },
      errors: () => all('.field-error').map((el) => el.textContent?.trim()),
    };
    await driver.settle();
    focused = [];
    for (const input of driver.inputs()) {
      const setFocus = async () => void focused.push(input.getAttribute('name')!);
      Object.defineProperty(input, 'setFocus', { value: setFocus });
    }
  });

  afterEach(() => {
    http.verify();
    clearStoredSession();
  });

  const save = () => page.click('ion-footer .btn-primary');
  const saveIsOff = () => page.el<HTMLIonButtonElement>('ion-footer .btn-primary')!.disabled;
  const nothingSent = () => http.expectNone(BODY_DATA_URL);

  it('asks for sex, year of birth, height and activity level, with nothing chosen yet', () => {
    expect(page.inputs().map((input) => [input.label, input.value])).toEqual([
      ['Year of birth', ''],
      ['Height (cm)', ''],
    ]);
    expect(page.el('[role="radiogroup"][aria-label="Sex"]')).toBeTruthy();
    expect(page.el('[role="radiogroup"][aria-label="Activity level"]')?.children.length).toBe(5);
    expect(page.el('[aria-checked="true"]')).toBeNull();
    expect(page.errors()).toEqual([]);
  });

  it('says that the figure is an estimate and not medical advice', () => {
    expect(page.text('.disclaimer')).toContain('an estimate');
    expect(page.text('.disclaimer')).toContain('not medical advice');
  });

  it('saves the four together, once, and opens the Dashboard', () => {
    page.fillAll();
    save();
    const req = expectBodyData(http, 'PUT');
    expect(req.request.body).toEqual(BODY_DATA);
    expect(page.el('form')!.hasAttribute('inert')).toBeTrue();
    page.submit();
    expect(openDashboard).not.toHaveBeenCalled();
    req.flush(BODY_DATA);
    expect(openDashboard).toHaveBeenCalledTimes(1);
  });

  it('can only be saved with all four, and Enter says what is missing', () => {
    expect(saveIsOff()).toBeTrue();
    page.submit();
    nothingSent();
    expect(page.errors()).toEqual([
      'Choose one of the two.',
      'Enter your year of birth.',
      'Enter your height.',
      'Choose an activity level.',
    ]);
    page.fillAll();
    expect(page.errors()).toEqual([]);
    expect(saveIsOff()).toBeFalse();
  });

  it('puts the focus on the first field that is wrong', () => {
    page.choose('Male');
    page.fill({ yearOfBirth: '1986' });
    page.submit();
    expect(focused).toEqual(['heightCm']);
  });

  const years = `Enter a year from ${thisYear - 100} to ${thisYear - 18}, for an age of 18 to 100.`;
  for (const [field, typed, message] of [
    ['yearOfBirth', String(thisYear - 101), years],
    ['yearOfBirth', String(thisYear - 17), years],
    ['yearOfBirth', '86', years],
    ['yearOfBirth', '1986.5', 'Enter a year, such as 1990.'],
    ['yearOfBirth', 'abc', 'Enter a year, such as 1990.'],
    ['heightCm', '99.9', 'Enter 100 to 250 cm.'],
    ['heightCm', '250.1', 'Enter 100 to 250 cm.'],
    ['heightCm', '1.80', 'Use at most one decimal place.'],
    ['heightCm', 'abc', 'Enter a number, such as 172.5.'],
  ]) {
    it(`refuses ${typed} as ${field} once the field is left: ${message}`, () => {
      page.fillAll();
      page.fill({ [field]: typed });
      expect(page.errors()).toEqual([]);
      page.leave(field);
      expect(page.errors()).toEqual([message]);
      expect(saveIsOff()).toBeTrue();
      page.submit();
      nothingSent();
    });
  }

  for (const [yearOfBirth, heightCm] of [
    [thisYear - 100, 100],
    [thisYear - 18, 250],
  ]) {
    it(`takes the limits themselves: ${yearOfBirth} and ${heightCm} cm`, () => {
      page.fillAll();
      page.fill({ yearOfBirth: String(yearOfBirth), heightCm: String(heightCm) });
      save();
      expect(expectBodyData(http, 'PUT').request.body).toEqual({ ...BODY_DATA, yearOfBirth, heightCm });
    });
  }

  it('keeps what was typed when saving fails, and says why', () => {
    page.fillAll();
    save();
    expectBodyData(http, 'PUT').error(new ProgressEvent('offline'));
    page.fill({});
    expect(page.text('ion-footer [role="alert"]')).toBe(saveError({ status: 0 } as never));
    expect(page.field('heightCm')!.value).toBe('165,5');
    expect(page.el('form')!.hasAttribute('inert')).toBeFalse();
    expect(openDashboard).not.toHaveBeenCalled();
    save();
    expectBodyData(http, 'PUT').flush(BODY_DATA);
    expect(openDashboard).toHaveBeenCalledTimes(1);
  });

  it('can be left by signing out', () => {
    const logout = spyOn(auth, 'logout');
    page.click('.sign-out');
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it('shows nothing of it to someone else who signs in, and lets the app decide again', () => {
    const navigateRoot = spyOn(TestBed.inject(NavController), 'navigateRoot').and.resolveTo(true);
    page.fillAll();
    auth.setSession(fakeToken({ id: 'u2', email: 'sam@example.com' }), 'r2');
    page.fill({});
    expect(page.el('form')).toBeNull();
    expect(navigateRoot).toHaveBeenCalledOnceWith('/dashboard');
  });
});
