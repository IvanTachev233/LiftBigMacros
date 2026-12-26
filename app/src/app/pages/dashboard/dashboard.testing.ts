import { DayGoal } from '../../core/goals.service';
import { fakeGoal } from '../log/log.testing';
import { nutritionOf } from '../nutrition/nutrition.testing';
import { TODAY } from '../trends/trends.testing';
import { CardData } from './card-view';

export const NO_DAY_GOAL: DayGoal = { goal: null, targets: null };

/** Someone who has just signed up: everything is loaded, and there is nothing in it */
export const newUser = (data: Partial<CardData> = {}): CardData => ({
  today: TODAY,
  expenditure: { algorithmVersion: 'filter-2', missing: 'WEIGH_IN', days: [] },
  trend: [],
  weighIns: [],
  goals: [],
  goal: NO_DAY_GOAL,
  intake: [],
  nutrition: nutritionOf(0),
  targets: [],
  checkIn: null,
  ...data,
});

export { fakeGoal };
