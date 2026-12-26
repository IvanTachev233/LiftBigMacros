import { Values, roundTo } from './nutrition';

// The same names and units as the API's nutrients.ts. Change both together.

export type NutrientGroup = 'Carbs' | 'Fats' | 'Vitamins' | 'Minerals' | 'Amino acids' | 'Other';

/** What each is called on screen, by the groups of the design and in its order. (wording: draft — Ivan to confirm) */
const LABELS = {
  Carbs: { fibreG: 'Fibre', sugarsG: 'Sugars', starchG: 'Starch', addedSugarsG: 'Added sugars' },
  Fats: {
    saturatedFatG: 'Saturated',
    monounsaturatedFatG: 'Monounsaturated',
    polyunsaturatedFatG: 'Polyunsaturated',
    transFatG: 'Trans fat',
    omega3G: 'Omega-3',
    omega3AlaG: 'Omega-3 ALA',
    omega3EpaG: 'Omega-3 EPA',
    omega3DhaG: 'Omega-3 DHA',
    omega6G: 'Omega-6',
    cholesterolMg: 'Cholesterol',
  },
  Vitamins: {
    vitaminAMcg: 'Vitamin A',
    vitaminB1Mg: 'Vitamin B1',
    vitaminB2Mg: 'Vitamin B2',
    vitaminB3Mg: 'Vitamin B3',
    vitaminB5Mg: 'Vitamin B5',
    vitaminB6Mg: 'Vitamin B6',
    vitaminB12Mcg: 'Vitamin B12',
    folateMcg: 'Folate',
    vitaminCMg: 'Vitamin C',
    vitaminDMcg: 'Vitamin D',
    vitaminEMg: 'Vitamin E',
    vitaminKMcg: 'Vitamin K',
  },
  Minerals: {
    calciumMg: 'Calcium',
    copperMg: 'Copper',
    ironMg: 'Iron',
    magnesiumMg: 'Magnesium',
    manganeseMg: 'Manganese',
    phosphorusMg: 'Phosphorus',
    potassiumMg: 'Potassium',
    saltG: 'Salt',
    seleniumMcg: 'Selenium',
    zincMg: 'Zinc',
  },
  'Amino acids': {
    cysteineG: 'Cysteine',
    histidineG: 'Histidine',
    isoleucineG: 'Isoleucine',
    leucineG: 'Leucine',
    lysineG: 'Lysine',
    methionineG: 'Methionine',
    phenylalanineG: 'Phenylalanine',
    threonineG: 'Threonine',
    tryptophanG: 'Tryptophan',
    tyrosineG: 'Tyrosine',
    valineG: 'Valine',
  },
  Other: { alcoholG: 'Alcohol', caffeineMg: 'Caffeine', cholineMg: 'Choline', waterG: 'Water' },
} as const satisfies Record<NutrientGroup, Record<string, string>>;

type KeysOf<T> = T extends unknown ? keyof T : never;
export type NutrientName = KeysOf<(typeof LABELS)[NutrientGroup]>;

/** Only those with a value: one that is not here is unknown, which is not 0 */
export type Nutrients = Partial<Record<NutrientName, number>>;

export interface WithNutrients {
  nutrients?: Nutrients;
}

export interface Nutrient {
  name: NutrientName;
  label: string;
  group: NutrientGroup;
  unit: 'g' | 'mg' | 'mcg';
}

/** The calories, a macro or a nutrient, as the API's nutrition names them */
export type ValueName = keyof Values | NutrientName;

export interface FoodValue {
  name: ValueName;
  /** In its group */
  label: string;
  /** On its own, where "Saturated" says too little */
  title: string;
  group: 'Calories' | 'Macros' | NutrientGroup;
  unit: 'kcal' | Nutrient['unit'];
  colour: 'kcal' | 'protein' | 'fat' | 'carbs' | 'other';
}

const unitOf = (name: string): Nutrient['unit'] => (name.endsWith('Mcg') ? 'mcg' : name.endsWith('Mg') ? 'mg' : 'g');

export const NUTRIENT_GROUPS = Object.keys(LABELS) as NutrientGroup[];

export const NUTRIENTS: Nutrient[] = NUTRIENT_GROUPS.reduce<Nutrient[]>(
  (all, group) => [
    ...all,
    ...Object.entries<string>(LABELS[group]).map(([name, label]) => ({
      name: name as NutrientName,
      label,
      group,
      unit: unitOf(name),
    })),
  ],
  [],
);

const FATS: NutrientName[] = ['saturatedFatG', 'monounsaturatedFatG', 'polyunsaturatedFatG'];

/** Everything a food can have a value for, in the order of the design */
export const FOOD_VALUES: FoodValue[] = [
  { name: 'kcal', label: 'Calories', title: 'Calories', group: 'Calories', unit: 'kcal', colour: 'kcal' },
  { name: 'proteinG', label: 'Protein', title: 'Protein', group: 'Macros', unit: 'g', colour: 'protein' },
  { name: 'fatG', label: 'Fat', title: 'Fat', group: 'Macros', unit: 'g', colour: 'fat' },
  { name: 'carbsG', label: 'Carbs', title: 'Carbs', group: 'Macros', unit: 'g', colour: 'carbs' },
  ...NUTRIENTS.map(
    (nutrient): FoodValue => ({
      ...nutrient,
      title: FATS.includes(nutrient.name) ? `${nutrient.label} fat` : nutrient.label,
      colour: 'other',
    }),
  ),
];

export const FOOD_VALUE_GROUPS: FoodValue['group'][] = ['Calories', 'Macros', ...NUTRIENT_GROUPS];

export const foodValue = (name: string): FoodValue | undefined => FOOD_VALUES.find((value) => value.name === name);

export const isNutrient = (name: ValueName): name is NutrientName =>
  !['kcal', 'proteinG', 'fatG', 'carbsG'].includes(name);

// As the API rounds those of an amount
const AMOUNT_PLACES = 4;

/** The nutrients of a part, such as 2 of 3 servings, from those of the whole */
export function nutrientsOfPart(nutrients: Nutrients | undefined, part: number, whole: number): Nutrients {
  const of: Nutrients = {};
  for (const [name, value] of Object.entries(nutrients ?? {})) {
    of[name as NutrientName] = roundTo((value * part) / whole, AMOUNT_PLACES);
  }
  return of;
}
