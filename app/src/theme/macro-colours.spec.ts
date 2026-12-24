import { COLOUR_BLINDNESS, contrast, difference } from './colour.testing';

const MACROS = ['--macro-protein', '--macro-fat', '--macro-carbs'];
const PAIRS = [
  ['--macro-protein', '--macro-fat'],
  ['--macro-protein', '--macro-carbs'],
  ['--macro-fat', '--macro-carbs'],
];

/** WCAG 2 contrast for graphics such as chart lines and bars */
const MIN_CONTRAST = 3;

/**
 * Smallest difference between two of the colours: the straight-line (Euclidean)
 * distance in OKLab times 100. Colour blindness is simulated after Machado,
 * Oliveira and Fernandes (2009) at severity 1.0, on linear-light sRGB. Both
 * are worked out in colour.testing.ts, whose constants are the published ones.
 */
const MIN_DIFFERENCE = 15; // (draft — Ivan to confirm)
const MIN_DIFFERENCE_COLOUR_BLIND = 8; // (draft — Ivan to confirm)

describe('Macro colours', () => {
  const root = document.documentElement;
  const token = (name: string) => getComputedStyle(root).getPropertyValue(name).trim();
  const round = (value: number) => Math.round(value * 100) / 100;

  afterEach(() => root.removeAttribute('data-theme'));

  for (const theme of ['dark', 'light'] as const) {
    describe(theme, () => {
      beforeEach(() => root.setAttribute('data-theme', theme));

      it('has a colour for protein, fat and carbs', () => {
        expect(MACROS.filter((name) => token(name) === '')).toEqual([]);
      });

      it('has a contrast of at least 3:1 against the background and the cards', () => {
        const pairs = [
          ...MACROS.map((name) => ({ name, on: '--surface' })),
          ...MACROS.map((name) => ({ name, on: '--bg' })),
        ];
        const low = pairs
          .map(({ name, on }) => ({ name, on, ratio: contrast(token(name), token(on)) }))
          .filter(({ ratio }) => !(ratio >= MIN_CONTRAST))
          .map((pair) => ({ ...pair, ratio: round(pair.ratio) }));
        expect(low).toEqual([]);
      });

      for (const vision of ['normal vision', ...COLOUR_BLINDNESS] as const) {
        it(`tells the three apart in ${vision}`, () => {
          const [kind, limit] =
            vision === 'normal vision'
              ? ([undefined, MIN_DIFFERENCE] as const)
              : ([vision, MIN_DIFFERENCE_COLOUR_BLIND] as const);
          const close = PAIRS.map(([a, b]) => ({ a, b, by: difference(token(a), token(b), kind) }))
            .filter(({ by }) => !(by >= limit))
            .map((pair) => ({ ...pair, by: round(pair.by) }));
          expect(close).toEqual([]);
        });
      }
    });
  }
});
