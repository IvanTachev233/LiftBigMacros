import type { NutrientName } from '../foods/nutrients';

export enum NutrientTargetKind {
  /** Reach at least the amount */
  MIN = 'MIN',
  /** Stay below it */
  MAX = 'MAX',
  /** Only the amount eaten is shown */
  NONE = 'NONE',
}

/** What to eat of a nutrient in a day, in the nutrient's own unit */
export interface NutrientTargetValue {
  kind: NutrientTargetKind;
  /** Null without a target */
  amount: number | null;
}

const { MIN, MAX, NONE } = NutrientTargetKind;

// Until the user sets their own. Those of Ivan's design (2026-12-26), which for
// vitamins and minerals are the reference intakes of an EU food label. The ones
// marked * are not in the design and follow the same list
// (draft — Ivan to confirm)
const DEFAULTS: Partial<Record<NutrientName, [NutrientTargetKind, number]>> = {
  fibreG: [MIN, 30],
  saturatedFatG: [MAX, 20],
  saltG: [MAX, 6],
  vitaminAMcg: [MIN, 800],
  vitaminB1Mg: [MIN, 1.1],
  vitaminB2Mg: [MIN, 1.4],
  vitaminB3Mg: [MIN, 16], // *
  vitaminB5Mg: [MIN, 6], // *
  vitaminB6Mg: [MIN, 1.4],
  vitaminB12Mcg: [MIN, 2.5],
  folateMcg: [MIN, 200],
  vitaminCMg: [MIN, 80],
  vitaminDMcg: [MIN, 5],
  vitaminEMg: [MIN, 12], // *
  vitaminKMcg: [MIN, 75], // *
  calciumMg: [MIN, 800],
  copperMg: [MIN, 1], // *
  ironMg: [MIN, 14],
  magnesiumMg: [MIN, 375],
  manganeseMg: [MIN, 2], // *
  phosphorusMg: [MIN, 700],
  potassiumMg: [MIN, 2000],
  seleniumMcg: [MIN, 55], // *
  zincMg: [MIN, 10],
};

export function defaultTarget(nutrient: NutrientName): NutrientTargetValue {
  const [kind, amount] = DEFAULTS[nutrient] ?? [NONE, null];
  return { kind, amount };
}
