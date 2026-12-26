import { formatDate } from '@angular/common';
import { CheckIn } from '../../core/check-ins.service';
import { Expenditure } from '../../core/expenditure.service';
import { MAINTAIN_KG } from '../../core/goal-rules';
import { DayGoal, SetGoal } from '../../core/goals.service';
import { NutrientTarget } from '../../core/nutrient-targets.service';
import { FoodValue, foodValue } from '../../core/nutrients';
import { IntakeDay, Nutrition } from '../../core/nutrition.service';
import { TrendDay, WeighIn } from '../../core/weigh-ins.service';
import { addDays } from '../log/days';
import { amountOf, targetOf, targetText } from '../nutrition/value-target';
import { progressOf } from '../plan/goal-progress';
import { averageOf, isUsable } from '../trends/bars';
import { MISSING_SHORT, kcalText } from '../trends/estimate-text';
import { HabitMarks, daysThisWeek, foodMarks, weighInMarks } from '../trends/habits';
import { changeText, weightText } from '../trends/weight-text';
import {
  Shape,
  balanceShapes,
  expenditureShapes,
  goalShapes,
  habitShapes,
  macroShapes,
  nothingShapes,
  rangeShapes,
  scaleShapes,
  targetShapes,
  trendShapes,
} from './card-shapes';
import { cardTitle } from './layout';

/** What the cards are made from; null or undefined is what hasn't been loaded yet */
export interface CardData {
  today: string;
  expenditure: Expenditure | null;
  trend: TrendDay[] | null;
  weighIns: WeighIn[] | null;
  goals: SetGoal[] | null;
  /** Today's goal and targets */
  goal: DayGoal | undefined;
  intake: IntakeDay[] | null;
  /** Today's */
  nutrition: Nutrition | null;
  targets: NutrientTarget[] | null;
  /** The one that waits; null without one, and until that is known */
  checkIn: CheckIn | null;
}

export interface CardView {
  title: string;
  period: string;
  /** "at least" in front of the figure */
  before?: string;
  figure: string;
  unit: string;
  /** How to get some data, when there is none */
  hint?: string;
  /** Small text at the target of a bar, and at both ends of one */
  labels?: { target?: string; start?: string; end?: string };
  shapes: Shape[];
  /** Where a tap leads */
  link: string;
}

const LAST_7 = 'Last 7 days';
const LINKS: Record<string, string> = {
  'weigh-ins': '/habits/weigh-ins',
  'food-logging': '/habits/food-logging',
};

type Part = Omit<CardView, 'title' | 'link'> & { link?: string };

/** Null until what the card shows is loaded */
export function cardView(id: string, data: CardData): CardView | null {
  const part = partOf(id, data);
  return part && { title: cardTitle(id), link: linkOf(id), ...part };
}

const linkOf = (id: string) => LINKS[id] ?? (foodValue(id) ? `/nutrition/${id}` : `/charts/${id}`);

/** Its figure in one line, for a screen reader and for Add card */
export function figureText({ before, figure, unit, hint }: CardView): string {
  return hint ? 'No data yet' : `${before ? `${before} ` : ''}${figure} ${unit}`;
}

function partOf(id: string, data: CardData): Part | null {
  switch (id) {
    case 'expenditure':
      return expenditure(data);
    case 'weight-trend':
      return weightTrend(data);
    case 'scale-weight':
      return scaleWeight(data);
    case 'energy-balance':
      return energyBalance(data);
    case 'goal-progress':
      return goalProgress(data);
    case 'weigh-ins':
      return data.weighIns && habit(weighInMarks(data.weighIns, data.today), data.today);
    case 'food-logging':
      return data.intake && habit(foodMarks(data.intake, data.today), data.today);
    case 'macros':
      return macros(data);
    default: {
      const value = foodValue(id);
      return value ? nutrient(value, data) : null;
    }
  }
}

const empty = (period: string, hint: string): Part => ({ period, figure: '', unit: '', hint, shapes: nothingShapes() });

const lastDays = (today: string, count: number) =>
  Array.from({ length: count }, (_, i) => addDays(today, i + 1 - count));

function expenditure({ expenditure: loaded }: CardData): Part | null {
  if (!loaded) return null;
  const days = loaded.days.slice(-7);
  if (!days.length) return empty(LAST_7, MISSING_SHORT[loaded.missing ?? 'WEIGH_IN']);
  const { estimateKcal } = days[days.length - 1];
  return { period: LAST_7, figure: kcalText(estimateKcal), unit: 'kcal', shapes: expenditureShapes(days) };
}

function weightTrend({ trend }: CardData): Part | null {
  if (!trend) return null;
  const kg = trend.slice(-7).map(({ trendWeightKg }) => trendWeightKg);
  if (!kg.length) return empty(LAST_7, 'Add a weigh-in');
  return { period: LAST_7, figure: weightText(kg[kg.length - 1]), unit: 'kg', shapes: trendShapes(kg) };
}

function scaleWeight({ weighIns }: CardData): Part | null {
  if (!weighIns) return null;
  const period = 'Last 7 weigh-ins';
  const kg = weighIns.slice(-7).map(({ weightKg }) => weightKg);
  if (!kg.length) return empty(period, 'Add a weigh-in');
  return { period, figure: weightText(kg[kg.length - 1]), unit: 'kg', shapes: scaleShapes(kg) };
}

function energyBalance({ expenditure: loaded, intake, today }: CardData): Part | null {
  if (!loaded || !intake) return null;
  if (!loaded.days.length) return empty(LAST_7, 'Needs expenditure');
  const eaten = new Map(intake.map(({ date, kcal }) => [date, kcal]));
  const burned = new Map(loaded.days.map(({ date, estimateKcal }) => [date, estimateKcal]));
  const days = lastDays(today, 7);
  const balance = loaded.days[loaded.days.length - 1].energyBalanceKcal;
  return {
    period: LAST_7,
    figure: balance === null ? '–' : kcalText(Math.abs(balance)),
    unit: balance === null ? 'kcal' : balance > 0 ? 'kcal surplus' : 'kcal deficit',
    shapes: balanceShapes(
      days.map((date) => eaten.get(date) ?? null),
      days.map((date) => burned.get(date) ?? null),
    ),
  };
}

/** (wording of maintaining: draft — Ivan to confirm) */
function goalProgress({ goals, trend, today }: CardData): Part | null {
  if (!goals || !trend) return null;
  const [goal] = goals;
  if (!goal) return { ...empty('No goal', 'Set a goal'), link: '/plan' };
  const period = `Since ${formatDate(`${goal.since}T00:00`, 'd MMM', 'en-US')}`;
  const progress = progressOf(goal, trend, today);
  if (!progress) return empty(period, 'Add a weigh-in');
  const { startKg, endKg, targetKg, percentDone } = progress;
  if (percentDone === null) {
    return {
      period,
      figure: changeText(endKg - targetKg),
      unit: 'kg from target',
      labels: { start: weightText(targetKg - MAINTAIN_KG), end: `${weightText(targetKg + MAINTAIN_KG)} kg` },
      shapes: rangeShapes((endKg - targetKg + MAINTAIN_KG) / (2 * MAINTAIN_KG)),
    };
  }
  return {
    period,
    figure: String(percentDone),
    unit: '% done',
    labels: { start: weightText(startKg), end: `${weightText(targetKg)} kg` },
    shapes: goalShapes(percentDone),
  };
}

const habit = (marks: HabitMarks, today: string): Part => ({
  period: 'Last 30 days',
  figure: `${daysThisWeek(marks, today)}/7`,
  unit: 'this week',
  shapes: habitShapes(lastDays(today, 30).map((date) => marks.get(date) ?? null)),
});

function macros({ intake, today }: CardData): Part | null {
  if (!intake) return null;
  if (!intake.length) return empty(LAST_7, 'Log your first food');
  const byDate = new Map(intake.map((day) => [day.date, day]));
  const days = lastDays(today, 7).map((date) => {
    const day = byDate.get(date);
    // An imported total can have calories alone
    if (!day || day.proteinG === null || day.fatG === null || day.carbsG === null) return null;
    return { protein: day.proteinG * 4, fat: day.fatG * 9, carbs: day.carbsG * 4 };
  });
  const from = addDays(today, -7);
  const average = averageOf(
    intake.filter((day) => day.date >= from && isUsable(day, today)).map(({ kcal }) => kcal),
  );
  return {
    period: LAST_7,
    figure: average === null ? '–' : kcalText(average),
    unit: 'kcal a day',
    shapes: macroShapes(days),
  };
}

function nutrient(value: FoodValue, { nutrition, goal, targets }: CardData): Part | null {
  if (!nutrition) return null;
  const target = targetOf(value, goal, targets?.find(({ nutrient: name }) => name === value.name));
  const sum = nutrition.values[value.name];
  // Nothing eaten is 0; food without a value for it is unknown, which is not 0
  const amount = sum ? sum.amount : nutrition.foods ? null : 0;
  return {
    period: 'Today',
    before: sum && sum.known < sum.of ? 'at least' : '',
    figure: amount === null ? '–' : amountOf(value, amount),
    unit: value.unit,
    labels: target ? { target: `${target.max ? 'max ' : ''}${targetText(target.amount)}` } : { start: 'No target' },
    shapes: targetShapes(amount ?? 0, target, value.colour === 'kcal' ? 'value' : value.colour),
  };
}
