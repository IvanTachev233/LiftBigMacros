// The same rules as the API's targets.ts, so that the calories follow a finger
// on the slider. Saving a goal answers what is stored. Change both together.

import { Sex } from './body-data.service';
import { Values } from './nutrition';

export type GoalKind = 'LOSE' | 'MAINTAIN' | 'GAIN';
export type MacroStyle = 'HIGH_CARB' | 'HIGH_PROTEIN' | 'HIGH_FAT' | 'CUSTOM';
export type WarningLine = 'LOSING_FAST' | 'GAINING_FAST' | 'FAR_BELOW_EXPENDITURE' | 'LOW_CALORIES';

export interface MacroSplit {
  proteinGPerKg: number;
  fatPercent: number;
}

/** Protein by trend weight, fat by calories; carbs fill the rest (Q20) */
export const SPLITS: Record<Exclude<MacroStyle, 'CUSTOM'>, MacroSplit> = {
  HIGH_CARB: { proteinGPerKg: 2, fatPercent: 20 },
  HIGH_PROTEIN: { proteinGPerKg: 2.4, fatPercent: 25 },
  HIGH_FAT: { proteinGPerKg: 2, fatPercent: 40 },
};

/** What targets are worked out from: the estimate and the trend weight of today */
export interface Basis {
  expenditureKcal: number;
  trendWeightKg: number;
  sex: Sex;
}

/** 7,700 kcal for each kg, over the days of a week */
const KCAL_A_DAY_PER_KG_A_WEEK = 7700 / 7;
const KCAL_STEP = 25;
const MACRO_STEP_G = 5;

/** The share of body weight a week above which a goal is fast */
export const FAST_PERCENT = { LOSE: 1, GAIN: 0.5 };
const FURTHEST_BELOW_EXPENDITURE_PERCENT = 25;
export const LOW_KCAL: Record<Sex, number> = { MALE: 1500, FEMALE: 1200 };

const roundToStep = (step: number, value: number) => Math.round(value / step) * step;

/** 0 or less when the speed leaves nothing to eat, which the API refuses */
export function targetKcal(kind: GoalKind, speedKgPerWeek: number, { expenditureKcal }: Basis): number {
  const change = { LOSE: -1, MAINTAIN: 0, GAIN: 1 }[kind] * speedKgPerWeek * KCAL_A_DAY_PER_KG_A_WEEK;
  return roundToStep(KCAL_STEP, expenditureKcal + change);
}

/** The targets of a split, and the calories it leaves for carbs, which can be below 0 */
export function targetsOf(kcal: number, split: MacroSplit, { trendWeightKg }: Basis): Values & { carbsKcal: number } {
  const proteinG = roundToStep(MACRO_STEP_G, split.proteinGPerKg * trendWeightKg);
  const fatG = roundToStep(MACRO_STEP_G, (kcal * split.fatPercent) / 100 / 9);
  const carbsKcal = kcal - proteinG * 4 - fatG * 9;
  return {
    kcal,
    proteinG,
    fatG,
    carbsG: Math.max(0, roundToStep(MACRO_STEP_G, carbsKcal / 4)),
    carbsKcal,
  };
}

/** The lines that a goal crosses (Q23). They keep nobody from choosing it */
export function linesCrossed(kind: GoalKind, speedKgPerWeek: number, kcal: number, basis: Basis): WarningLine[] {
  const percentAWeek = (speedKgPerWeek / basis.trendWeightKg) * 100;
  const percentBelow = (1 - kcal / basis.expenditureKcal) * 100;
  const lines: [WarningLine, boolean][] = [
    ['LOSING_FAST', kind === 'LOSE' && percentAWeek > FAST_PERCENT.LOSE],
    ['GAINING_FAST', kind === 'GAIN' && percentAWeek > FAST_PERCENT.GAIN],
    ['FAR_BELOW_EXPENDITURE', percentBelow > FURTHEST_BELOW_EXPENDITURE_PERCENT],
    ['LOW_CALORIES', kcal < LOW_KCAL[basis.sex]],
  ];
  return lines.filter(([, crossed]) => crossed).map(([line]) => line);
}

/** How far trend weight and calories may be from the target while maintaining (Ivan's design, 2026-12-26) */
export const MAINTAIN_KG = 0.7;
export const MAINTAIN_KCAL = 125;
