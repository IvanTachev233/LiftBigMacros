import { formatNumber } from '@angular/common';
import { EstimateState, ExpenditureDay, MissingForEstimate } from '../../core/expenditure.service';

// (all wording: draft — Ivan to confirm)

export const STATE_NAMES: Record<EstimateState, string> = {
  ON_PAUSE: 'On pause',
  UPDATING: 'Updating',
  CONFIDENT: 'Confident',
};

/** What each state means for the user; the numbers are those of docs/spec.md, "Expenditure" */
export const STATE_MEANINGS: Record<EstimateState, string> = {
  ON_PAUSE:
    'The estimate waits for more data. It moves again with food logged on at least 4 of the last 7 days and 2 weigh-ins in the last 14.',
  UPDATING: 'The estimate moves with what you log, and its range is still wide.',
  CONFIDENT: 'The range is narrow enough to set calories by.',
};

/** What the estimate can't start without, short enough for a card */
export const MISSING_SHORT: Record<MissingForEstimate, string> = {
  WEIGH_IN: 'Starts with your first weigh-in',
  BODY_DATA: 'Needs your body data, in Profile',
};

export const MISSING_LONG: Record<MissingForEstimate, string> = {
  WEIGH_IN: 'The estimate starts with your first weigh-in.',
  BODY_DATA: 'The estimate needs your body data. Enter it in Profile.',
};

/** "2,560": whole numbers, as calories are everywhere */
export const kcalText = (kcal: number) => formatNumber(kcal, 'en-US', '1.0-0');

/** "2,350 – 2,790" */
export const rangeText = ({ lowKcal, highKcal }: ExpenditureDay) => `${kcalText(lowKcal)} – ${kcalText(highKcal)}`;
