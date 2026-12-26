import { importProvidersFrom } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { EstimateState, ExpenditureDay, MissingForEstimate } from '../../core/expenditure.service';
import { WeighIn } from '../../core/weigh-ins.service';
import { addDays } from '../log/days';

export const TODAY = '2026-12-25';

// Ionic's controllers need what forRoot() provides
export const trendsProviders = [
  provideHttpClient(),
  provideHttpClientTesting(),
  provideRouter([]),
  importProvidersFrom(IonicModule.forRoot({ animated: false })),
];

export const weighIn = (date: string, weightKg: number): WeighIn => ({ date, weightKg });

/** The series as the API answers it, with a made-up trend: 70 kg on the first day and 0.01 kg more each day */
export function fakeSeries(weighIns: WeighIn[], to = TODAY) {
  const rows = [];
  const first = weighIns[0]?.date ?? '9999-12-31';
  for (let date = first; date <= to; date = addDays(date, 1)) {
    const scaleWeightKg = weighIns.find((w) => w.date === date)?.weightKg ?? null;
    rows.push({ date, scaleWeightKg, trendWeightKg: 70 + rows.length / 100 });
  }
  return rows;
}

export const seriesUrl = (to = TODAY) => `/api/weight-series?to=${to}`;

/** The two requests of one load */
export function expectLoad(http: HttpTestingController, to = TODAY) {
  const list = http.expectOne({ method: 'GET', url: '/api/weigh-ins' });
  const series = http.expectOne({ method: 'GET', url: seriesUrl(to) });
  return {
    list,
    series,
    answer: (weighIns: WeighIn[]) => {
      list.flush(weighIns);
      series.flush(fakeSeries(weighIns, to));
    },
  };
}

/**
 * Made-up estimates up to a day, one for each state given: 2,500 kcal on the
 * first day and 10 more each day, 300 kcal to either side, a deficit of 400
 */
export const fakeEstimates = (states: EstimateState[], to = TODAY): ExpenditureDay[] =>
  states.map((state, i) => {
    const estimateKcal = 2500 + 10 * i;
    return {
      date: addDays(to, i + 1 - states.length),
      estimateKcal,
      lowKcal: estimateKcal - 300,
      highKcal: estimateKcal + 300,
      state,
      energyBalanceKcal: -400,
    };
  });

export const expenditureUrl = (to = TODAY) => `/api/expenditure?to=${to}`;

/** The estimates' request, sent whenever the weigh-ins are loaded and something shows them */
export function expectEstimates(http: HttpTestingController, to = TODAY) {
  const req = http.expectOne({ method: 'GET', url: expenditureUrl(to) });
  return {
    req,
    answer: (days: ExpenditureDay[], missing: MissingForEstimate | null = null) =>
      req.flush({ algorithmVersion: 'filter-2', missing, days }),
  };
}
