import { formatNumber } from '@angular/common';
import { EstimateState, ExpenditureDay, MissingForEstimate } from '../../core/expenditure.service';

// (all wording: draft — Ivan to confirm)

export const STATE_NAMES: Record<EstimateState, string> = {
  ON_PAUSE: 'On pause',
  UPDATING: 'Updating',
  CONFIDENT: 'Confident',
};

/** What each state means for the user (Ivan's design, 2026-12-26) */
export const STATE_MEANINGS: Record<EstimateState, string> = {
  ON_PAUSE: 'Too little was logged this week. The figure stays as it is until you log again.',
  UPDATING: 'New logs are changing the estimate. It settles after about a week of logging.',
  CONFIDENT: 'There is enough food and weight logged to trust this figure.',
};

/** What the estimate can't start without, short enough for a card */
export const MISSING_SHORT: Record<MissingForEstimate, string> = {
  WEIGH_IN: 'Add a weigh-in',
  BODY_DATA: 'Needs your body data',
};

export const MISSING_LONG: Record<MissingForEstimate, string> = {
  WEIGH_IN: 'The estimate starts with your first weigh-in.',
  BODY_DATA: 'The estimate needs your body data. Enter it in More.',
};

/** "2,560": whole numbers, as calories are everywhere */
export const kcalText = (kcal: number) => formatNumber(kcal, 'en-US', '1.0-0');

/** "+180", "−202" or "0" */
export function signedKcal(kcal: number): string {
  const whole = Math.round(kcal);
  return whole === 0 ? '0' : `${whole < 0 ? '−' : '+'}${kcalText(Math.abs(whole))}`;
}

/** "2,350 – 2,790" */
export const rangeText = ({ lowKcal, highKcal }: ExpenditureDay) => `${kcalText(lowKcal)} – ${kcalText(highKcal)}`;
