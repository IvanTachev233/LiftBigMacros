import { SetGoal } from '../../core/goals.service';
import { HttpTestingController } from '@angular/common/http/testing';
import { DayGoal } from '../../core/goals.service';
import { TODAY, expectLoad, trendsProviders, weighIn } from '../trends/trends.testing';
import { fakeGoal } from '../log/log.testing';

export { TODAY, trendsProviders as planProviders };

/** From 70 to 65 kg at 0.5 kg a week, unless told otherwise */
export const setGoal = (goal: Partial<SetGoal> = {}): SetGoal => ({
  since: '2026-12-01',
  endsOn: null,
  kind: 'LOSE',
  targetWeightKg: 65,
  speedKgPerWeek: 0.5,
  macroStyle: 'HIGH_PROTEIN',
  proteinGPerKg: null,
  fatPercent: null,
  ...goal,
});

/** The two requests for the goals */
export function answerGoals(http: HttpTestingController, goals: SetGoal[], today: DayGoal = fakeGoal()) {
  http.expectOne({ method: 'GET', url: '/api/goals' }).flush(goals);
  http
    .expectOne({ method: 'GET', url: `/api/goals/${TODAY}` })
    .flush(goals.length ? today : { goal: null, targets: null });
}

/** A trend that starts at 70 kg on a day and goes up by 0.01 kg a day; none without the day */
export const answerWeights = (http: HttpTestingController, from: string | null) =>
  expectLoad(http).answer(from ? [weighIn(from, 70)] : []);
