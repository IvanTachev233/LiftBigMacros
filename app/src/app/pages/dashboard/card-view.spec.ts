import { Expenditure } from '../../core/expenditure.service';
import { setGoal } from '../plan/plan.testing';
import { intakeDay, nutrientTarget, nutritionOf } from '../nutrition/nutrition.testing';
import { TODAY, fakeEstimates, fakeSeries, weighIn } from '../trends/trends.testing';
import { CardData, cardView, figureText } from './card-view';
import { fakeGoal, newUser } from './dashboard.testing';
import { defaultLayout } from './layout';

const estimates = (count: number): Expenditure => ({
  algorithmVersion: 'filter-2',
  missing: null,
  days: fakeEstimates(Array(count).fill('CONFIDENT')),
});

describe('What the cards of the Dashboard show', () => {
  const figure = (id: string, data: Partial<CardData>) => {
    const { period, before, figure: value, unit } = cardView(id, newUser(data))!;
    return [period, before, value, unit].filter(Boolean).join(' ');
  };
  const ids = defaultLayout().reduce<string[]>((all, { cards }) => [...all, ...cards], []);

  it('is nothing until it is loaded', () => {
    const nothing: CardData = {
      today: TODAY,
      expenditure: null,
      trend: null,
      weighIns: null,
      goals: null,
      goal: undefined,
      intake: null,
      nutrition: null,
      targets: null,
      checkIn: null,
    };
    for (const id of ids) expect(cardView(id, nothing)).withContext(id).toBeNull();
  });

  it('says without data how to get some', () => {
    const hint = (id: string, data: Partial<CardData> = {}) => cardView(id, newUser(data))!.hint;
    expect(hint('expenditure')).toBe('Add a weigh-in');
    expect(hint('expenditure', { expenditure: { algorithmVersion: 'filter-2', missing: 'BODY_DATA', days: [] } })).toBe(
      'Needs your body data',
    );
    expect(hint('weight-trend')).toBe('Add a weigh-in');
    expect(hint('scale-weight')).toBe('Add a weigh-in');
    expect(hint('energy-balance')).toBe('Needs expenditure');
    expect(hint('macros')).toBe('Log your first food');
    expect(hint('goal-progress')).toBe('Set a goal');
    expect(cardView('goal-progress', newUser())!.link).toBe('/plan');
    expect(hint('goal-progress', { goals: [setGoal()] })).toBe('Add a weigh-in');
    expect(figureText(cardView('macros', newUser())!)).toBe('No data yet');
  });

  it('has the latest expenditure, trend weight and weigh-in', () => {
    const weighIns = [weighIn('2026-12-24', 71.4), weighIn(TODAY, 71)];
    const trend = fakeSeries(weighIns);
    expect(figure('expenditure', { expenditure: estimates(3) })).toBe('Last 7 days 2,520 kcal');
    expect(figure('weight-trend', { trend })).toBe('Last 7 days 70.0 kg');
    expect(figure('scale-weight', { weighIns })).toBe('Last 7 weigh-ins 71.0 kg');
  });

  it('names an energy balance as a deficit or a surplus', () => {
    const expenditure = estimates(2);
    const last = expenditure.days[1];
    expect(figure('energy-balance', { expenditure })).toBe('Last 7 days 400 kcal deficit');
    last.energyBalanceKcal = 150;
    expect(figure('energy-balance', { expenditure })).toBe('Last 7 days 150 kcal surplus');
    last.energyBalanceKcal = null;
    expect(figure('energy-balance', { expenditure })).toBe('Last 7 days – kcal');
  });

  it('has the share of the goal, or the distance from a weight to keep', () => {
    const trend = fakeSeries([weighIn('2026-12-01', 70)]);
    const gain = setGoal({ kind: 'GAIN', targetWeightKg: 72 });
    expect(figure('goal-progress', { trend, goals: [gain] })).toBe('Since 1 Dec 12 % done');
    expect(cardView('goal-progress', newUser({ trend, goals: [gain] }))!.labels).toEqual({
      start: '70.0',
      end: '72.0 kg',
    });
    const keep = setGoal({ kind: 'MAINTAIN', targetWeightKg: 70, speedKgPerWeek: null });
    expect(figure('goal-progress', { trend, goals: [keep] })).toBe('Since 1 Dec +0.2 kg from target');
  });

  it('counts the days of this week with a weigh-in or food', () => {
    const intake = [intakeDay('2026-12-20', 2000), intakeDay('2026-12-21', 2000), intakeDay(TODAY, 300)];
    expect(figure('food-logging', { intake })).toBe('Last 30 days 2/7 this week');
    expect(figure('weigh-ins', { weighIns: [weighIn(TODAY, 71)] })).toBe('Last 30 days 1/7 this week');
    expect(figure('weigh-ins', {})).toBe('Last 30 days 0/7 this week');
  });

  it('averages the calories of the last seven full days, without today', () => {
    const intake = [
      intakeDay('2026-12-17', 9000),
      intakeDay('2026-12-18', 2000),
      intakeDay('2026-12-20', 500, { partlyLogged: true }),
      intakeDay('2026-12-24', 2400),
      intakeDay(TODAY, 100),
    ];
    expect(figure('macros', { intake })).toBe('Last 7 days 2,200 kcal a day');
    expect(figure('macros', { intake: [intakeDay(TODAY, 100)] })).toBe('Last 7 days – kcal a day');
  });

  describe('of a nutrient', () => {
    it("is today's amount, with the target of the goal or its own", () => {
      const data = {
        goal: fakeGoal(),
        nutrition: nutritionOf(4, { kcal: 1234.4, fibreG: 18.75, saturatedFatG: 9 }),
        targets: [nutrientTarget('fibreG'), nutrientTarget('saturatedFatG', { kind: 'MAX', amount: 20 })],
      };
      expect(figure('kcal', data)).toBe('Today 1,234 kcal');
      expect(figure('fibreG', data)).toBe('Today 18.8 g');
      expect(['kcal', 'fibreG', 'saturatedFatG'].map((id) => cardView(id, newUser(data))!.labels)).toEqual([
        { target: '2,400' },
        { target: '30' },
        { target: 'max 20' },
      ]);
      expect(cardView('ironMg', newUser(data))!.labels).toEqual({ start: 'No target' });
      expect(cardView('fibreG', newUser(data))!.link).toBe('/nutrition/fibreG');
    });

    it('is "at least" when a food has no value, and unknown when none has', () => {
      const nutrition = nutritionOf(4, { fibreG: [12, 3] });
      expect(figure('fibreG', { nutrition })).toBe('Today at least 12 g');
      expect(figure('ironMg', { nutrition })).toBe('Today – mg');
      expect(figureText(cardView('fibreG', newUser({ nutrition }))!)).toBe('at least 12 g');
    });

    it('is 0 while nothing was eaten', () => {
      expect(figure('ironMg', {})).toBe('Today 0 mg');
    });
  });
});
