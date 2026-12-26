import { Basis } from '../../core/goal-rules';
import { GoalForm, formOf, newForm, readGoal, speedText, stepped, typeSpeed } from './goal-form';
import { setGoal } from './plan.testing';

describe('The form of a goal', () => {
  const basis: Basis = {
    expenditureKcal: 2500,
    trendWeightKg: 72.24,
    sex: 'MALE',
  };
  const form = (change: Partial<GoalForm> = {}): GoalForm => ({
    ...newForm(basis),
    kind: 'LOSE',
    ...change,
  });
  const target = (kind: 'LOSE' | 'GAIN' | 'MAINTAIN', text: string) =>
    readGoal(form({ kind, targets: { ...newForm(basis).targets, [kind]: text } }), basis);

  it('starts with a target for each kind, a slow speed, and no kind or split', () => {
    expect(newForm(basis)).toEqual(
      jasmine.objectContaining({
        kind: null,
        targets: { LOSE: '70.0', MAINTAIN: '72.2', GAIN: '74.5' },
        speed: 0.25,
        style: null,
      }),
    );
  });

  it('opens a goal as it was set', () => {
    const goal = setGoal({
      targetWeightKg: 68.5,
      macroStyle: 'CUSTOM',
      proteinGPerKg: 1.8,
      fatPercent: 35,
    });
    expect(formOf(goal, basis)).toEqual(
      jasmine.objectContaining({
        kind: 'LOSE',
        speed: 0.5,
        style: 'CUSTOM',
        protein: '1.8',
        fat: '35',
      }),
    );
    expect(formOf(goal, basis).targets.LOSE).toBe('68.5');
    // One from before a target was asked for
    const old = setGoal({
      kind: 'MAINTAIN',
      targetWeightKg: null,
      speedKgPerWeek: null,
    });
    expect(formOf(old, basis).targets.MAINTAIN).toBe('72.2');
  });

  it('steps to the next half kilogram, and stays within the limits', () => {
    expect(stepped('70.0', 1, 0.5)).toBe('70.5');
    expect(stepped('70.2', 1, 0.5)).toBe('70.5');
    expect(stepped('70.2', -1, 0.5)).toBe('70.0');
    expect(stepped('70.5', -1, 1)).toBe('70.0');
    expect(stepped('35', -1, 0.5)).toBe('35.0');
    expect(stepped('250', 1, 1)).toBe('250.0');
    expect(stepped('what', 1, 0.5)).toBe('what');
  });

  it('refuses a target on the wrong side of the trend weight, or outside 35 to 250 kg', () => {
    expect(target('LOSE', '72.1').targetProblem).toBe('');
    expect(target('LOSE', '72.2').targetProblem).toContain('below your trend weight, 72.2 kg');
    expect(target('GAIN', '72.2').targetProblem).toContain('above your trend weight, 72.2 kg');
    expect(target('GAIN', '72,3').targetKg).toBe(72.3);
    expect(target('MAINTAIN', '60').targetProblem).toBe('');
    for (const text of ['', 'x', '34.9', '250.1']) {
      expect(target('MAINTAIN', text).targetProblem).toBe('Enter a weight between 35 and 250 kg.');
      expect(target('MAINTAIN', text).choice).toBeNull();
    }
    expect(target('LOSE', '70.25').targetProblem).toBe('Use at most one decimal place.');
  });

  it('has one speed in four units, of which the typed one keeps its text', () => {
    const at = { ...basis, trendWeightKg: 80 };
    const typed = form();
    const all = () =>
      (['kgAWeek', 'percentAWeek', 'kgAMonth', 'percentAMonth'] as const).map((field) => speedText(typed, field, at));
    expect(all()).toEqual(['0.25', '0.31', '1', '1.3']);
    typeSpeed(typed, 'percentAWeek', '0.50', at);
    expect(typed.speed).toBe(0.4);
    expect(all()).toEqual(['0.4', '0.50', '1.6', '2']);
    typeSpeed(typed, 'kgAMonth', '3', at);
    expect(typed.speed).toBe(0.75);
    for (const text of ['', '0', 'x', '21']) {
      typeSpeed(typed, 'kgAMonth', text, at);
      expect(typed.speed).toBeNull();
      expect(all()).toEqual(['', '', text, '']);
      expect(readGoal(typed, at).speedProblem).toBe('Enter a speed between 0.01 and 5 kg a week.');
    }
  });

  it('warns about a fast speed, and stops only when nothing is left to eat', () => {
    const at = (speed: number) => readGoal(form({ speed, style: 'HIGH_CARB' }), basis);
    expect(at(0.25).warnings).toEqual([]);
    expect(at(0.25).kcal).toBe(2225);
    expect(at(1).warnings.length).toBe(3);
    expect(at(1).warnings[0]).toContain('faster than 1% of your body weight');
    expect(at(1).choice).not.toBeNull();
    expect(at(3)).toEqual(
      jasmine.objectContaining({
        kcal: 0,
        nothingLeft: true,
        warnings: [],
        choice: null,
      }),
    );
  });

  it('gives what is sent only once everything is answered', () => {
    expect(readGoal(form(), basis).choice).toBeNull();
    expect(readGoal(form({ style: 'HIGH_FAT' }), basis).choice).toEqual({
      kind: 'LOSE',
      targetWeightKg: 70,
      speedKgPerWeek: 0.25,
      macroStyle: 'HIGH_FAT',
      proteinGPerKg: null,
      fatPercent: null,
    });
    expect(readGoal(form({ style: 'HIGH_FAT', kind: null }), basis).choice).toBeNull();
    const maintain = readGoal(form({ kind: 'MAINTAIN', style: 'CUSTOM', speed: null }), basis);
    expect(maintain.choice).toEqual({
      kind: 'MAINTAIN',
      targetWeightKg: 72.2,
      speedKgPerWeek: null,
      macroStyle: 'CUSTOM',
      proteinGPerKg: 2,
      fatPercent: 30,
    });
  });

  it('refuses a split of your own that is no number, or leaves no carbs', () => {
    const own = (protein: string, fat: string) => readGoal(form({ style: 'CUSTOM', protein, fat }), basis);
    expect(own('1.8', '30').splits.CUSTOM.problem).toBe('');
    for (const [protein, fat] of [
      ['', '30'],
      ['11', '30'],
      ['2', '30.5'],
      ['2', '0'],
      ['5', '60'],
    ]) {
      expect(own(protein, fat).splits.CUSTOM.problem).not.toBe('');
      expect(own(protein, fat).choice).toBeNull();
    }
    expect(own('5', '60').splits.CUSTOM.problem).toContain('no calories for carbs');
  });
});
