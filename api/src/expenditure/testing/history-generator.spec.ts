import { KCAL_PER_KG } from '../day';
import {
  generateHistory,
  type History,
  type HistoryOptions,
  type Removal,
} from './history-generator';

const DAYS = 120;

const base: HistoryOptions = {
  seed: 1,
  startDate: '2025-01-01',
  days: DAYS,
  startWeightKg: 80,
  expenditure: { kind: 'constant', kcal: 2500 },
  intake: { kind: 'balance', surplusKcal: -300, variationKcal: 400 },
  scaleNoiseKg: 1,
};

function generate(changes: Partial<HistoryOptions> = {}): History {
  const history = generateHistory({ ...base, ...changes });
  const expectedDays = changes.days ?? DAYS;
  expect(history.days).toHaveLength(expectedDays);
  expect(history.truth).toHaveLength(expectedDays);
  return history;
}

function removedDays(
  history: History,
  field: 'scaleWeightKg' | 'intakeKcal',
): number[] {
  return history.days.flatMap((day, i) => (day[field] === null ? [i] : []));
}

/** Scale weight minus true weight, for a history with every weigh-in. */
function scaleOffsets(history: History): number[] {
  return history.days.map(
    (day, i) => (day.scaleWeightKg ?? NaN) - history.truth[i].weightKg,
  );
}

describe('generateHistory', () => {
  describe('seed', () => {
    const everythingOn: Partial<HistoryOptions> = {
      waterEvent: { startDay: 60, buildDays: 3, offsetKg: -2 },
      removeWeighIns: { kind: 'random', fraction: 0.2 },
      removeIntake: { kind: 'random', fraction: 0.5 },
    };

    it('gives the same history for the same seed', () => {
      expect(generate(everythingOn)).toEqual(generate(everythingOn));
    });

    it('gives another history for another seed', () => {
      const first = generate();
      const second = generate({ seed: 2 });
      expect(second.days).not.toEqual(first.days);
      expect(second.truth).not.toEqual(first.truth);
    });

    it('does not change intake when only the scale noise changes', () => {
      expect(generate({ scaleNoiseKg: 0 }).truth).toEqual(generate().truth);
    });
  });

  it('dates the days one after another from the start date', () => {
    const history = generate({ startDate: '2024-02-28', days: 3 });
    const dates = ['2024-02-28', '2024-02-29', '2024-03-01'];
    expect(history.days.map((day) => day.date)).toEqual(dates);
    expect(history.truth.map((day) => day.date)).toEqual(dates);
  });

  it('keeps the truth out of the engine input', () => {
    for (const day of generate().days) {
      expect(Object.keys(day).sort()).toEqual([
        'date',
        'intakeKcal',
        'scaleWeightKg',
      ]);
    }
  });

  describe('true weight', () => {
    it('changes by the summed energy balance over 120 days', () => {
      const { truth } = generate({
        expenditure: {
          kind: 'series',
          kcal: Array.from({ length: DAYS }, (_, i) => 2400 + (i % 7) * 50),
        },
      });
      expect(new Set(truth.map((day) => day.expenditureKcal)).size).toBe(7);
      expect(new Set(truth.map((day) => day.intakeKcal)).size).toBeGreaterThan(
        100,
      );

      const balance = truth
        .slice(0, -1)
        .reduce((sum, day) => sum + day.intakeKcal - day.expenditureKcal, 0);
      const change = truth[DAYS - 1].weightKg - truth[0].weightKg;
      expect(Math.abs(change)).toBeGreaterThan(1);
      expect(Math.abs(change - balance / KCAL_PER_KG)).toBeLessThan(0.001);
    });

    it('starts at the start weight and moves 1 kg for 7,700 kcal', () => {
      const { truth } = generate({
        days: 3,
        expenditure: { kind: 'constant', kcal: 2500 },
        intake: { kind: 'constant', kcal: 2500 + 7700 },
      });
      expect(truth[0].weightKg).toBe(80);
      expect(truth[1].weightKg).toBeCloseTo(81, 9);
      expect(truth[2].weightKg).toBeCloseTo(82, 9);
    });
  });

  describe('scale noise', () => {
    it('stays within the amplitude and uses its whole width', () => {
      const offsets = scaleOffsets(generate());
      expect(Math.max(...offsets)).toBeLessThanOrEqual(1);
      expect(Math.min(...offsets)).toBeGreaterThanOrEqual(-1);
      expect(Math.max(...offsets)).toBeGreaterThan(0.8);
      expect(Math.min(...offsets)).toBeLessThan(-0.8);
    });

    it.each([0, undefined])(
      'gives scale weight equal to true weight for amplitude %p',
      (scaleNoiseKg) => {
        const { days, truth } = generate({ scaleNoiseKg });
        expect(days.map((day) => day.scaleWeightKg)).toEqual(
          truth.map((day) => day.weightKg),
        );
      },
    );
  });

  describe('expenditure', () => {
    it('steps to the new value on the step day', () => {
      const { truth } = generate({
        expenditure: {
          kind: 'step',
          fromKcal: 2500,
          toKcal: 2800,
          stepDay: 60,
        },
      });
      expect(truth.map((day) => day.expenditureKcal)).toEqual([
        ...new Array<number>(60).fill(2500),
        ...new Array<number>(60).fill(2800),
      ]);
    });

    it('returns a supplied series as given', () => {
      const kcal = [2500, 2650, 2400];
      const { truth } = generate({
        days: 3,
        expenditure: { kind: 'series', kcal },
      });
      expect(truth.map((day) => day.expenditureKcal)).toEqual(kcal);
    });
  });

  describe('intake', () => {
    it('gives the engine the true intake', () => {
      const { days, truth } = generate();
      expect(days.map((day) => day.intakeKcal)).toEqual(
        truth.map((day) => day.intakeKcal),
      );
    });

    it('returns a supplied series as given', () => {
      const kcal = [2100, 0, 3050];
      const { truth } = generate({
        days: 3,
        intake: { kind: 'series', kcal },
      });
      expect(truth.map((day) => day.intakeKcal)).toEqual(kcal);
    });

    it('is the same every day when constant without variation', () => {
      const { truth } = generate({
        days: 3,
        intake: { kind: 'constant', kcal: 2200 },
      });
      expect(truth.map((day) => day.intakeKcal)).toEqual([2200, 2200, 2200]);
    });

    it('follows expenditure when set as a balance', () => {
      const { truth } = generate({
        days: 3,
        expenditure: { kind: 'series', kcal: [2500, 2650, 2400] },
        intake: { kind: 'balance', surplusKcal: -500 },
      });
      expect(truth.map((day) => day.intakeKcal)).toEqual([2000, 2150, 1900]);
    });

    it('varies within the stated amount', () => {
      const { truth } = generate({
        intake: { kind: 'constant', kcal: 2200, variationKcal: 400 },
      });
      const intake = truth.map((day) => day.intakeKcal);
      expect(Math.min(...intake)).toBeGreaterThanOrEqual(1800);
      expect(Math.max(...intake)).toBeLessThanOrEqual(2600);
      expect(Math.max(...intake) - Math.min(...intake)).toBeGreaterThan(600);
    });
  });

  describe('water event', () => {
    it('builds up on the scale, stays, and leaves true weight alone', () => {
      const without = generate({ days: 7, scaleNoiseKg: 0 });
      const history = generate({
        days: 7,
        scaleNoiseKg: 0,
        waterEvent: { startDay: 2, buildDays: 3, offsetKg: -2 },
      });
      expect(history.truth).toEqual(without.truth);
      const expected = [0, 0, -2 / 3, -4 / 3, -2, -2, -2];
      scaleOffsets(history).forEach((offset, i) => {
        expect(offset).toBeCloseTo(expected[i], 9);
      });
    });

    it('ends after its last day', () => {
      const history = generate({
        days: 6,
        scaleNoiseKg: 0,
        waterEvent: { startDay: 1, buildDays: 1, offsetKg: 1.5, lastDay: 3 },
      });
      const expected = [0, 1.5, 1.5, 1.5, 0, 0];
      scaleOffsets(history).forEach((offset, i) => {
        expect(offset).toBeCloseTo(expected[i], 9);
      });
    });
  });

  describe('removed days', () => {
    const removals: [string, Removal][] = [
      ['a list', { kind: 'days', days: [0, 5, 119] }],
      ['a range', { kind: 'range', firstDay: 50, lastDay: 59 }],
      ['a random half', { kind: 'random', fraction: 0.5 }],
    ];

    it.each(removals)(
      'removes only intake for %s and changes nothing else',
      (_case, removal) => {
        const full = generate();
        const history = generate({ removeIntake: removal });
        const removed = removedDays(history, 'intakeKcal');
        expect(removed.length).toBeGreaterThan(0);
        expect(history.truth).toEqual(full.truth);
        expect(history.days).toEqual(
          full.days.map((day, i) =>
            removed.includes(i) ? { ...day, intakeKcal: null } : day,
          ),
        );
      },
    );

    it.each(removals)(
      'removes only weigh-ins for %s and changes nothing else',
      (_case, removal) => {
        const full = generate();
        const history = generate({ removeWeighIns: removal });
        const removed = removedDays(history, 'scaleWeightKg');
        expect(removed.length).toBeGreaterThan(0);
        expect(history.truth).toEqual(full.truth);
        expect(history.days).toEqual(
          full.days.map((day, i) =>
            removed.includes(i) ? { ...day, scaleWeightKg: null } : day,
          ),
        );
      },
    );

    it('removes exactly the listed days and the range with both ends', () => {
      const history = generate({
        removeIntake: { kind: 'days', days: [0, 5, 119] },
        removeWeighIns: { kind: 'range', firstDay: 50, lastDay: 59 },
      });
      expect(removedDays(history, 'intakeKcal')).toEqual([0, 5, 119]);
      expect(removedDays(history, 'scaleWeightKg')).toEqual([
        50, 51, 52, 53, 54, 55, 56, 57, 58, 59,
      ]);
    });

    it('removes about half at random, other days for each of 10 seeds', () => {
      const perSeed = Array.from({ length: 10 }, (_, seed) =>
        removedDays(
          generate({ seed, removeIntake: { kind: 'random', fraction: 0.5 } }),
          'intakeKcal',
        ),
      );
      for (const removed of perSeed) {
        expect(removed.length).toBeGreaterThan(DAYS * 0.35);
        expect(removed.length).toBeLessThan(DAYS * 0.65);
      }
      expect(new Set(perSeed.map((removed) => removed.join())).size).toBe(10);
    });

    it('chooses random weigh-ins and random intake days separately', () => {
      const half: Removal = { kind: 'random', fraction: 0.5 };
      const history = generate({ removeIntake: half, removeWeighIns: half });
      expect(removedDays(history, 'scaleWeightKg')).not.toEqual(
        removedDays(history, 'intakeKcal'),
      );
    });

    it('removes nothing for a fraction of 0 and everything for 1', () => {
      const history = generate({
        removeIntake: { kind: 'random', fraction: 0 },
        removeWeighIns: { kind: 'random', fraction: 1 },
      });
      expect(removedDays(history, 'intakeKcal')).toHaveLength(0);
      expect(removedDays(history, 'scaleWeightKg')).toHaveLength(DAYS);
    });
  });

  describe('options that cannot give the history asked for', () => {
    const cases: [string, Partial<HistoryOptions>][] = [
      ['no days', { days: 0 }],
      ['part of a day', { days: 1.5 }],
      ['negative noise', { scaleNoiseKg: -1 }],
      [
        'an expenditure series of the wrong length',
        { expenditure: { kind: 'series', kcal: [2500] } },
      ],
      [
        'an intake series of the wrong length',
        { intake: { kind: 'series', kcal: [2500] } },
      ],
      [
        'a step outside the history',
        {
          expenditure: {
            kind: 'step',
            fromKcal: 2500,
            toKcal: 2800,
            stepDay: DAYS,
          },
        },
      ],
      [
        'a water event outside the history',
        { waterEvent: { startDay: DAYS, buildDays: 3, offsetKg: -2 } },
      ],
      [
        'a water event that takes no days',
        { waterEvent: { startDay: 5, buildDays: 0, offsetKg: -2 } },
      ],
      [
        'a removed day outside the history',
        { removeIntake: { kind: 'days', days: [DAYS] } },
      ],
      [
        'a removed range that ends before it starts',
        { removeWeighIns: { kind: 'range', firstDay: 10, lastDay: 9 } },
      ],
      [
        'a fraction above 1',
        { removeIntake: { kind: 'random', fraction: 50 } },
      ],
    ];

    it.each(cases)('rejects %s', (_case, changes) => {
      expect(() => generateHistory({ ...base, ...changes })).toThrow(
        RangeError,
      );
    });

    const water = { startDay: 60, buildDays: 3, offsetKg: -2 };
    const step = { kind: 'step', fromKcal: 2500, toKcal: 2800 } as const;

    it.each<[string, Partial<HistoryOptions>, string]>([
      [
        'a step on the first day, which leaves no day before it',
        { expenditure: { ...step, stepDay: 0 } },
        'stepDay is 1 or later, or there is no step: 0',
      ],
      [
        'an empty list of removed weigh-ins',
        { removeWeighIns: { kind: 'days', days: [] } },
        'The list of removed days is empty',
      ],
      [
        'an empty list of removed intake days',
        { removeIntake: { kind: 'days', days: [] } },
        'The list of removed days is empty',
      ],
      [
        'a water event whose last day comes before its full offset',
        { waterEvent: { ...water, lastDay: 61 } },
        'waterEvent lasts 2 days and needs 3 to reach its full offset',
      ],
      [
        'a water event cut short by the end of the history',
        { waterEvent: { ...water, startDay: DAYS - 2 } },
        'waterEvent lasts 2 days and needs 3 to reach its full offset',
      ],
    ])('rejects %s, and says why', (_case, changes, message) => {
      const generating = () => generateHistory({ ...base, ...changes });
      expect(generating).toThrow(RangeError);
      expect(generating).toThrow(message);
    });

    it('accepts a step on the second day', () => {
      const { truth } = generate({ expenditure: { ...step, stepDay: 1 } });
      expect(truth[0].expenditureKcal).toBe(2500);
      expect(truth[1].expenditureKcal).toBe(2800);
    });

    it('accepts a water event that reaches its full offset on its last day', () => {
      const history = generate({
        scaleNoiseKg: 0,
        waterEvent: { ...water, lastDay: 62 },
      });
      expect(scaleOffsets(history)[62]).toBeCloseTo(-2, 9);
    });
  });
});
