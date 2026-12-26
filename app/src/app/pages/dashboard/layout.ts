import { FOOD_VALUES } from '../../core/nutrients';
import { SavedGroup } from '../../core/dashboard.service';

// Which cards the Dashboard can have, and their order. Nothing here changes the
// groups it is given.

/** The same ids as the API's dashboard-layout.ts. Change both together */
export const GROUPS = [
  { id: 'insights', name: 'Insights' },
  { id: 'habits', name: 'Habits' },
  { id: 'nutrition', name: 'Nutrition' },
  { id: 'body', name: 'Body' },
] as const;
export type GroupId = (typeof GROUPS)[number]['id'];

export interface CardGroup {
  id: GroupId;
  cards: string[];
}

/** A group in Add card, and the group of the Dashboard its cards go to */
interface CardSet {
  name: string;
  home: GroupId;
  cards: { id: string; title: string }[];
}

const valuesOf = (group: string) =>
  FOOD_VALUES.filter((value) => value.group === group).map(({ name, title }) => ({ id: name as string, title }));

export const CARD_SETS: CardSet[] = [
  {
    name: 'Insights',
    home: 'insights',
    cards: [
      { id: 'expenditure', title: 'Expenditure' },
      { id: 'weight-trend', title: 'Weight trend' },
      { id: 'energy-balance', title: 'Energy balance' },
      { id: 'goal-progress', title: 'Goal progress' },
    ],
  },
  {
    name: 'Habits',
    home: 'habits',
    cards: [
      { id: 'weigh-ins', title: 'Weigh-ins' },
      { id: 'food-logging', title: 'Food logging' },
    ],
  },
  { name: 'Body', home: 'body', cards: [{ id: 'scale-weight', title: 'Scale weight' }] },
  {
    name: 'Nutrition',
    home: 'nutrition',
    cards: [{ id: 'macros', title: 'Macros' }, ...valuesOf('Calories'), ...valuesOf('Macros')],
  },
  ...['Carbs', 'Fats', 'Vitamins', 'Minerals', 'Amino acids', 'Other'].map(
    (name): CardSet => ({ name, home: 'nutrition', cards: valuesOf(name) }),
  ),
];

const TITLES = new Map(
  CARD_SETS.reduce<[string, string][]>(
    (all, { cards }) => [...all, ...cards.map(({ id, title }): [string, string] => [id, title])],
    [],
  ),
);
export const cardTitle = (id: string) => TITLES.get(id) ?? '';
export const groupName = (id: GroupId) => GROUPS.find((group) => group.id === id)!.name;

/** By Ivan's design (2026-12-26) */
export const defaultLayout = (): CardGroup[] => [
  { id: 'insights', cards: ['expenditure', 'weight-trend', 'energy-balance', 'goal-progress'] },
  { id: 'habits', cards: ['weigh-ins', 'food-logging'] },
  { id: 'nutrition', cards: ['macros', 'kcal', 'proteinG', 'fatG', 'carbsG', 'fibreG'] },
  { id: 'body', cards: ['scale-weight'] },
];

/** The saved order. A card that this app doesn't know, as from a newer one, is left out */
export function layoutOf(saved: readonly SavedGroup[] | null): CardGroup[] {
  if (!saved) return defaultLayout();
  const groups = saved
    .filter(({ id }) => GROUPS.some((group) => group.id === id))
    .map(({ id, cards }) => ({ id: id as GroupId, cards: cards.filter((card) => TITLES.has(card)) }));
  const missing = GROUPS.filter(({ id }) => !groups.some((group) => group.id === id));
  return [...groups, ...missing.map(({ id }) => ({ id, cards: [] }))];
}

export const isSameLayout = (a: readonly CardGroup[], b: readonly CardGroup[]) =>
  JSON.stringify(a.map(({ id, cards }) => [id, cards])) === JSON.stringify(b.map(({ id, cards }) => [id, cards]));

export function removeCard(groups: readonly CardGroup[], card: string): CardGroup[] {
  return groups.map(({ id, cards }) => ({ id, cards: cards.filter((other) => other !== card) }));
}

/** At the end of the group it belongs to */
export function addCard(groups: readonly CardGroup[], card: string): CardGroup[] {
  const home = CARD_SETS.find(({ cards }) => cards.some(({ id }) => id === card))?.home;
  return home ? putLast(groups, card, home) : [...groups];
}

export function putLast(groups: readonly CardGroup[], card: string, group: GroupId): CardGroup[] {
  return removeCard(groups, card).map(({ id, cards }) => ({ id, cards: id === group ? [...cards, card] : cards }));
}

/** To the place of another card, which moves on */
export function putAt(groups: readonly CardGroup[], card: string, over: string): CardGroup[] {
  const target = groups.find(({ cards }) => cards.includes(over));
  if (!target || card === over) return [...groups];
  const at = target.cards.indexOf(over);
  return removeCard(groups, card).map(({ id, cards }) => ({
    id,
    cards: id === target.id ? [...cards.slice(0, at), card, ...cards.slice(at)] : cards,
  }));
}

/** One place up (-1) or down (1), into the next group from the end of its own */
export function moveCard(groups: readonly CardGroup[], card: string, by: -1 | 1): CardGroup[] {
  const at = groups.findIndex(({ cards }) => cards.includes(card));
  if (at < 0) return [...groups];
  const { cards } = groups[at];
  const over = cards[cards.indexOf(card) + by];
  if (over) return putAt(groups, card, over);
  const next = groups[at + by];
  if (!next) return [...groups];
  return by < 0 || !next.cards.length ? putLast(groups, card, next.id) : putAt(groups, card, next.cards[0]);
}

export function moveGroup(groups: readonly CardGroup[], group: GroupId, by: number): CardGroup[] {
  const at = groups.findIndex(({ id }) => id === group);
  const others = groups.filter(({ id }) => id !== group);
  const to = Math.max(0, Math.min(others.length, at + by));
  return [...others.slice(0, to), groups[at], ...others.slice(to)];
}

/** Whether Move up and Move down would do anything */
export function canMove(groups: readonly CardGroup[], card: string) {
  const [first, last] = [groups[0], groups[groups.length - 1]];
  return { up: first.cards[0] !== card, down: last.cards[last.cards.length - 1] !== card };
}
