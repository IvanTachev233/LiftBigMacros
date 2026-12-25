import { Refusal, typedNumber } from '../../core/typed-number';

/** The message for each field that is wrong, by the field's name, in the order they are checked */
export type Problems = Record<string, string>;

/** Decimal places of typed grams, calories and macros */
export const TYPED_PLACES = 1;
const MIN_GRAMS = 0.1;

// (wording here and below, and in the forms: draft — Ivan to confirm)
const NUMBER_MESSAGES = {
  'not-a-number': 'Enter a number, such as 12.5.',
  'too-many-decimals': 'Use at most one decimal place, and nothing between thousands.',
};

/** Reads the typed fields of a form one by one, and collects why any is refused */
export function readFields() {
  const problems: Problems = {};

  /** NaN when it is refused */
  const number = (field: string, text: string, min: number, max: number, messages: Partial<Record<Refusal, string>>) => {
    const value = typedNumber(text, { places: TYPED_PLACES, min, max });
    if (typeof value === 'number') return value;
    problems[field] = { ...NUMBER_MESSAGES, ...messages }[value] ?? '';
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
