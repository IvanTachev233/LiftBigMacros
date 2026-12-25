import { importProvidersFrom } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { IonicModule } from '@ionic/angular';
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
