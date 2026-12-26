import { LogEntry } from '../../core/food-log.service';
import { FoodValue, NutrientName, isNutrient } from '../../core/nutrients';
import { Values } from '../../core/nutrition';
import { entryName } from '../log/amount';

export interface Source {
  name: string;
  amount: number;
  /** Of the day's known amount, from 0 to 100 */
  percent: number;
}

/** Null for an entry that has no value for it, which is not 0 */
function amountIn(entry: LogEntry, { name }: FoodValue): number | null {
  if (!isNutrient(name)) return entry[name as keyof Values];
  return entry.nutrients?.[name] ?? null;
}

/** Which foods of a day a value came from, the most first, and the names of those that have none for it */
export function sourcesOf(entries: readonly LogEntry[], value: FoodValue): { sources: Source[]; without: string[] } {
  const amounts = new Map<string, number>();
  const without = new Set<string>();
  for (const entry of entries) {
    const name = entryName(entry);
    const amount = amountIn(entry, value);
    if (amount === null) without.add(name);
    else amounts.set(name, (amounts.get(name) ?? 0) + amount);
    // A recipe with an ingredient that has no value for it (wording: draft — Ivan to confirm)
    if (amount !== null && entry.incompleteNutrients?.includes(value.name as NutrientName)) {
      without.add(`part of ${name}`);
    }
  }
  const total = Array.from(amounts.values()).reduce((sum, amount) => sum + amount, 0);
  const sources = Array.from(amounts, ([name, amount]) => ({
    name,
    amount,
    percent: total ? Math.round((amount / total) * 100) : 0,
  }));
  return {
    sources: sources.filter(({ amount }) => amount > 0).sort((a, b) => b.amount - a.amount),
    without: Array.from(without),
  };
}

/** "Bread", "Bread and Soup" or "Bread, Soup and Cake" */
export function listOf(names: readonly string[]): string {
  const last = names[names.length - 1];
  return names.length < 2 ? (last ?? '') : `${names.slice(0, -1).join(', ')} and ${last}`;
}
