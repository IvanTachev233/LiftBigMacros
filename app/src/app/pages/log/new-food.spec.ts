import { Component, importProvidersFrom } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { RouteReuseStrategy, Router, provideRouter } from '@angular/router';
import { IonicModule, IonicRouteStrategy } from '@ionic/angular';
import { routes } from '../../app-routing.module';
import { AuthService } from '../../core/auth.service';
import { clearStoredSession, fakeToken } from '../../core/auth.testing';
import { Food } from '../../core/foods.service';
import { BAR, OATS, foodFrom } from '../library/food.testing';
import { fakeDay, NO_GOAL } from './log.testing';

@Component({ template: '<ion-app><ion-router-outlet></ion-router-outlet></ion-app>', imports: [IonicModule] })
class HostComponent {}

/** The app's own routes in Ionic's outlet, which keeps the pages below, with real modals */
describe('A new food from the add flow', () => {
  let fixture: ComponentFixture<HostComponent>;
  let http: HttpTestingController;
  let own: Food[];

  const el = <T = HTMLElement>(selector: string) => document.querySelector(selector) as T | null;
  const names = () => Array.from(document.querySelectorAll('app-add-flow .food-name')).map((e) => e.textContent!.trim());

  /** Answers whatever the pages ask for */
  const answer = () => {
    for (const req of http.match(() => true)) {
      const { url, method, body } = req.request;
      if (req.cancelled) continue;
      if (method === 'POST') {
        own = [foodFrom('new', body), ...own];
        req.flush(own[0]);
      } else if (url.startsWith('/api/goals/')) req.flush(NO_GOAL);
      else if (url.startsWith('/api/days/')) req.flush(fakeDay([], { date: url.slice('/api/days/'.length) }));
      else req.flush(url === '/api/foods' ? own : [own[own.length - 1]]);
    }
  };
  const until = async (what: string, met: () => unknown) => {
    for (let i = 0; i < 200; i++) {
      answer();
      fixture.detectChanges();
      if (met()) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    fail(`Never came: ${what}`);
  };
  const type = (selector: string, value: string) => {
    const input = el<HTMLIonInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new CustomEvent('ionInput', { detail: { value }, bubbles: true }));
  };
  const openEditor = async () => {
    await until('the Log tab', () => el('app-log ion-footer .btn-primary'));
    el('app-log ion-footer .btn-primary')!.click();
    await until('the add flow', () => names().length);
    type('app-add-flow ion-input[name="time"]', '07:30');
    el('app-add-flow .new-food')!.click();
    await until('the editor, uncovered', () => el('app-food-editor ion-input[name="name"]') && !el('ion-modal'));
    expect(TestBed.inject(Router).url).toBe('/library/foods/new');
  };
  const backInFlow = () => until('the add flow again', () => names().length);
  const time = () => el<HTMLIonInputElement>('app-add-flow ion-input[name="time"]')!.value;

  beforeEach(async () => {
    own = [foodFrom('oats', OATS)];
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter(routes),
        { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
        importProvidersFrom(IonicModule.forRoot({ animated: false })),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(AuthService).setSession(fakeToken(), 'r1');
    fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement);
    fixture.detectChanges();
    await TestBed.inject(Router).navigateByUrl('/log');
  });

  afterEach(async () => {
    await el<HTMLIonModalElement>('ion-modal')?.dismiss();
    fixture.destroy();
    (fixture.nativeElement as HTMLElement).remove();
    clearStoredSession();
  });

  it('comes back with it first in the list, and the time as it was set', async () => {
    await openEditor();
    type('app-food-editor ion-input[name="name"]', BAR.name);
    for (const [name, value] of [
      ['kcal', '370'],
      ['proteinG', '30'],
      ['fatG', '5'],
      ['carbsG', '40'],
    ]) {
      type(`app-food-editor ion-input[name="${name}"]`, value);
    }
    fixture.detectChanges();
    el('app-food-editor ion-footer .btn-primary')!.click();
    await backInFlow();
    expect(TestBed.inject(Router).url).toBe('/log');
    expect(names()).toEqual(['Bar', 'Oats']);
    expect(time()).toBe('07:30');
  });

  it('comes back without one when nothing was saved', async () => {
    await openEditor();
    el('app-food-editor ion-back-button')!.click();
    await backInFlow();
    expect(TestBed.inject(Router).url).toBe('/log');
    expect(names()).toEqual(['Oats']);
    expect(time()).toBe('07:30');
  });

  it('stays away when the user went elsewhere', async () => {
    await openEditor();
    await TestBed.inject(Router).navigateByUrl('/nutrition');
    await until('Nutrition', () => el('app-nutrition'));
    await TestBed.inject(Router).navigateByUrl('/log');
    await until('the Log tab', () => !el('app-log')!.classList.contains('ion-page-hidden'));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(el('app-add-flow')).toBeNull();
  });
});
