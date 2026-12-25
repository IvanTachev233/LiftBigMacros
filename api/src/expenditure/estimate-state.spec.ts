import {
  CONFIDENT_RANGE_KCAL,
  EstimateState,
  estimateState,
} from './estimate-state';

describe('estimateState', () => {
  const ranging = (widthKcal: number, holding = false) => ({
    estimateKcal: 2500,
    lowKcal: 2500 - widthKcal / 2,
    highKcal: 2500 + widthKcal / 2,
    holding,
  });

  it('is confident up to the width, and updating past it', () => {
    expect(CONFIDENT_RANGE_KCAL).toBe(500);
    expect(estimateState(ranging(499))).toBe(EstimateState.CONFIDENT);
    expect(estimateState(ranging(500))).toBe(EstimateState.CONFIDENT);
    expect(estimateState(ranging(502))).toBe(EstimateState.UPDATING);
  });

  it('is on pause while holding, however narrow or wide the range', () => {
    expect(estimateState(ranging(100, true))).toBe(EstimateState.ON_PAUSE);
    expect(estimateState(ranging(900, true))).toBe(EstimateState.ON_PAUSE);
  });
});
