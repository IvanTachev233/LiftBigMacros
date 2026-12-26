import { Refusal, typedNumber } from '../../core/typed-number';

/** The message for each field that is wrong, by the field's name, in the order they are checked */
export type Problems = Record<string, string>;

/** Decimal places of typed grams, calories and macros */
export const TYPED_PLACES = 1;
const MIN_GRAMS = 0.1;

// (wording here and below, and in the forms: draft — Ivan to confirm)
const NOT_A_NUMBER = 'Enter a number, such as 12.5.';
const PLACES: Record<number, string> = { 1: 'one decimal place', 3: 'three decimal places' };

/** Reads the typed fields of a form one by one, and collects why any is refused */
export function readFields() {
  const problems: Problems = {};

  /** NaN when it is refused */
  const number = (
    field: string,
    text: string,
    min: number,
    max: number,
    messages: Partial<Record<Refusal, string>>,
    places = TYPED_PLACES,
  ) => {
    const value = typedNumber(text, { places, min, max });
    if (typeof value === 'number') return value;
    const decimals = `Use at most ${PLACES[places]}, and nothing between thousands.`;
    problems[field] = { 'not-a-number': NOT_A_NUMBER, 'too-many-decimals': decimals, ...messages }[value] ?? '';
    return NaN;
  };
  const weight = (field: string, text: string, max: number) =>
    number(field, text, MIN_GRAMS, max, {
      empty: 'Enter the weight.',
      'below-min': `Use at least ${MIN_GRAMS} g.`,
      'above-max': `Use at most ${max} g.`,
    });
  const name = (field: string, text: string, max: number) => {
    const typed = text.trim();
    if (!typed) problems[field] = 'Enter a name.';
    if (typed.length > max) problems[field] = `Use at most ${max} characters.`;
    return typed;
  };

  return { problems, number, weight, name };
}
