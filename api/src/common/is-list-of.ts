import { ValidateBy } from 'class-validator';

// The same id can be written in small letters and in capitals
const inSmallLetters = (value: unknown) => String(value).toLowerCase();

/**
 * A list of `least` to `most` plain values, all different, where capitals make
 * no difference. It gives one message for the whole list; class-validator's own
 * checks would each give another. `items` says in the message what they are.
 */
export function IsListOf(
  isItem: (value: unknown) => boolean,
  least: number,
  most: number,
  items: string,
): PropertyDecorator {
  return ValidateBy(
    {
      name: 'isListOf',
      validator: {
        validate: (value: unknown) =>
          Array.isArray(value) &&
          value.length >= least &&
          value.length <= most &&
          value.every(isItem) &&
          new Set(value.map(inSmallLetters)).size === value.length,
      },
    },
    { message: `$property must be ${least} to ${most} different ${items}` },
  );
}
