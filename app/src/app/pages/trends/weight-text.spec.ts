import { changeText, weightText } from './weight-text';

describe('Weights as text', () => {
  it('always have one decimal place', () => {
    expect([73, 73.24, 100.25].map(weightText)).toEqual(['73.0', '73.2', '100.3']);
  });

  it('say whether a change is a gain or a loss, but not of one that rounds to nothing', () => {
    expect([1.26, -0.4, -2.96, 0, 0.04, -0.04].map(changeText)).toEqual(['+1.3', '−0.4', '−3.0', '0.0', '0.0', '0.0']);
  });
});
