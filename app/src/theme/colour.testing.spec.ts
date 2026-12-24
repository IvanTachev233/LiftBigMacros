import { COLOUR_BLINDNESS, contrast, difference, linearRgb, oklab, simulate } from './colour.testing';

describe('Colour maths', () => {
  const expectClose = (actual: number[], expected: number[], decimals: number) => {
    expect(actual.length).toBe(expected.length);
    actual.forEach((value, i) => expect(value).toBeCloseTo(expected[i], decimals));
  };

  it('refuses anything but #rrggbb, such as a token that is not set', () => {
    for (const value of ['', '#fff', 'red', '#12345g', '#11223344']) {
      expect(() => linearRgb(value)).toThrowError(`Not a #rrggbb colour: "${value}"`);
    }
  });

  it('measures contrast from 1 to 21, whichever colour comes first', () => {
    expect(contrast('#ffffff', '#000000')).toBeCloseTo(21, 5);
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#ff6a3d', '#ff6a3d')).toBe(1);
  });

  it('converts white and pure red to their known OKLab values', () => {
    expectClose(oklab(linearRgb('#ffffff')), [1, 0, 0], 4);
    expectClose(oklab(linearRgb('#ff0000')), [0.628, 0.225, 0.126], 3);
  });

  for (const kind of COLOUR_BLINDNESS) {
    it(`${kind}: leaves greys as they are`, () => {
      for (const grey of ['#000000', '#808080', '#ffffff']) {
        expectClose(simulate(linearRgb(grey), kind), linearRgb(grey), 5);
      }
    });

    it(`${kind}: keeps to colours a screen can show`, () => {
      for (const hex of ['#ff0000', '#00ff00', '#0000ff', '#ffff00', '#00ffff', '#ff00ff']) {
        for (const channel of simulate(linearRgb(hex), kind)) {
          expect(channel).toBeGreaterThanOrEqual(0);
          expect(channel).toBeLessThanOrEqual(1);
        }
      }
    });
  }

  it('brings red and green much closer under deuteranopia, but not under tritanopia', () => {
    const normal = difference('#ff0000', '#00ff00');
    expect(normal).toBeGreaterThan(50);
    expect(difference('#ff0000', '#00ff00', 'deuteranopia')).toBeLessThan(normal / 2);
    expect(difference('#ff0000', '#00ff00', 'tritanopia')).toBeGreaterThan(normal / 2);
  });
});
