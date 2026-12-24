import { ValidateBy, ValidationArguments } from 'class-validator';

export function hasDecimals(value: unknown, atMost: number): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    Number(value.toFixed(atMost)) === value
  );
}

/**
 * A number with at most `places` decimal places. class-validator's IsNumber
 * throws on one that JavaScript writes with an exponent, such as 0.0000001,
 * which would answer a 500.
 */
export function IsDecimal(places: number, message?: string): PropertyDecorator {
  return ValidateBy({
    name: 'isDecimal',
    validator: {
      validate: (value: unknown) => hasDecimals(value, places),
      defaultMessage: (args?: ValidationArguments) =>
        message ??
        `${args?.property} must be a number with at most ${places} decimal ${places === 1 ? 'place' : 'places'}`,
    },
  });
}
