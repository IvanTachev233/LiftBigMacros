import { importProvidersFrom } from '@angular/core';
import { ComponentFixture } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { LogEntry, LoggedDay } from '../../core/food-log.service';
import { Food, Product, Serving } from '../../core/foods.service';
import { DayGoal } from '../../core/goals.service';
import { sumOf } from '../../core/nutrition';

// Ionic's ModalController needs what forRoot() provides
export const logProviders = [
  provideHttpClient(),
  provideHttpClientTesting(),
  provideRouter([]),
  importProvidersFrom(IonicModule.forRoot({ animated: false })),
];

export const NO_CONTENT = { status: 204, statusText: 'No Content' };
export const NOT_FOUND = { status: 404, statusText: 'Not Found' };
export const SERVER_ERROR = { status: 500, statusText: 'Internal Server Error' };

export const NO_GOAL: DayGoal = { goal: null, targets: null };

/** 2,400 kcal, 175 g protein, 65 g fat and 280 g carbs */
export const fakeGoal = (): DayGoal => ({
  goal: {
    startsOn: '2026-12-01',
    since: '2026-12-01',
    kind: 'LOSE',
    targetWeightKg: 70,
    speedKgPerWeek: 0.25,
    macroStyle: 'HIGH_PROTEIN',
    proteinGPerKg: null,
    fatPercent: null,
  },
  targets: { startsOn: '2026-12-01', kcal: 2400, proteinG: 175, fatG: 65, carbsG: 280 },
});

/** Every request for a goal so far. The page also asks for the check-in, which no test but its own answers */
export const goalRequests = (http: HttpTestingController) => {
  http.match(({ url }) => url.startsWith('/api/check-ins/'));
  return http.match(({ url }) => url.startsWith('/api/goals/'));
};

/** An entry as the API answers it: 150 g of a made-up food unless told otherwise */
export function fakeEntry(entry: Partial<LogEntry> = {}): LogEntry {
  return {
    id: 'e1',
    date: '2026-12-25',
    time: '08:10',
    kind: 'FOOD',
    name: 'Oats',
    foodId: 'f1',
    grams: 150,
    serving: null,
    recipeId: null,
    recipe: null,
    kcal: 555,
    proteinG: 19.5,
    fatG: 10.5,
    carbsG: 90,
    ...entry,
  };
}

export const fakeQuickAdd = (entry: Partial<LogEntry> = {}) =>
  fakeEntry({ id: 'q1', kind: 'QUICK_ADD', name: 'Lunch out', foodId: null, grams: null, ...entry });

export const fakeRecipeEntry = (entry: Partial<LogEntry> = {}) =>
  fakeEntry({
    id: 'r1',
    kind: 'RECIPE',
    name: 'Stew',
    foodId: null,
    grams: null,
    recipeId: 'rec1',
    recipe: { servings: 4, cookedGrams: null, servingCount: 1.5 },
    ...entry,
  });

export function fakeDay(entries: LogEntry[] = [], day: Partial<LoggedDay> = {}): LoggedDay {
  return { date: '2026-12-25', partlyLogged: false, totals: sumOf(entries), entries, ...day };
}

export function fakeFood(id: string, name: string, servings: Pick<Serving, 'name' | 'grams'>[] = []): Food {
  const per100g = { kcal: 370, proteinG: 13, fatG: 7, carbsG: 60 };
  return {
    id,
    name,
    nutrition: { grams: 100, ...per100g },
    per100g,
    servings: servings.map((serving, i) => ({ id: `${id}-s${i + 1}`, ...per100g, ...serving })),
  };
}

export function fakeProduct(barcode: string, name: string, brand: string | null = null): Product {
  return { barcode, name, brand, per100g: { kcal: 235, proteinG: 8, fatG: 2, carbsG: 45 } };
}

/** Puts the component in a modal, as Ionic does, and hears how it is closed */
export function putInModal(fixture: ComponentFixture<unknown>) {
  const modal = document.createElement('ion-modal');
  const dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
  Object.defineProperty(modal, 'dismiss', { value: dismiss });
  modal.append(fixture.nativeElement as HTMLElement);
  return { modal, dismiss };
}
