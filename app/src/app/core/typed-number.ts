/** Why a typed number is refused; each screen has its own message for it */
export type Refusal = 'empty' | 'not-a-number' | 'too-many-decimals' | 'below-min' | 'above-max';

/**
 * Reads what was typed in a decimal field, with a comma or a point. Decimal
 * places count as typed, zeros too: "1,000" is meant as a thousand, and
 * refusing it is better than reading it as 1.
 */
export function typedNumber(
  text: string,
  { places, min, max }: { places: number; min: number; max: number },
): number | Refusal {
  const typed = text.trim().replace(',', '.');
  if (!typed) return 'empty';
  if (!/^(\d+\.?\d*|\.\d+)$/.test(typed)) return 'not-a-number';
  if ((typed.split('.')[1] ?? '').length > places) return 'too-many-decimals';
  const value = Number(typed);
  if (value < min) return 'below-min';
  if (value > max) return 'above-max';
  return value;
}
