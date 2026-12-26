import { VALUE_NAMES } from '../nutrition/nutrition-sums';

export const GROUP_IDS = ['insights', 'habits', 'nutrition', 'body'] as const;

/** The cards there are: some of their own, and one for each value of a food */
export const CARD_IDS: readonly string[] = [
  'expenditure',
  'weight-trend',
  'energy-balance',
  'goal-progress',
  'weigh-ins',
  'food-logging',
  'scale-weight',
  'macros',
  ...VALUE_NAMES,
];

export interface DashboardGroup {
  id: (typeof GROUP_IDS)[number];
  /** In their order; a card can stand in any group */
  cards: string[];
}

/** Every group once, in any order, and no card twice */
export function isLayout(value: unknown): value is DashboardGroup[] {
  if (!Array.isArray(value) || value.length !== GROUP_IDS.length) return false;
  const groups = value as unknown[];
  const ids: unknown[] = [];
  const cards: unknown[] = [];
  for (const group of groups) {
    if (typeof group !== 'object' || group === null) return false;
    const { id, cards: own, ...rest } = group as Record<string, unknown>;
    if (Object.keys(rest).length > 0 || !Array.isArray(own)) return false;
    ids.push(id);
    cards.push(...(own as unknown[]));
  }
  return (
    GROUP_IDS.every((id) => ids.includes(id)) &&
    new Set(cards).size === cards.length &&
    cards.every((card) => CARD_IDS.includes(card as string))
  );
}
