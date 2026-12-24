import { Transform } from 'class-transformer';
import { ValidateBy, ValidationArguments } from 'class-validator';

const trimmed = (value: unknown): unknown =>
  typeof value === 'string' ? value.trim() : value;

/** Drops the spaces around a text; anything else is left for the checks. */
export function Trim(): PropertyDecorator {
  return Transform(({ value }) => trimmed(value));
}

/** As Trim, with an empty text meaning that none was given. */
export function TrimToNull(): PropertyDecorator {
  return Transform(({ value }) => {
    const text = trimmed(value);
    return text === '' ? null : text;
  });
}

/** A text of 1 to `max` characters */
export function IsName(max: number): PropertyDecorator {
  return ValidateBy({
    name: 'isName',
    validator: {
      validate: (value: unknown) =>
        typeof value === 'string' &&
        value.length >= 1 &&
        value.length <= max &&
        // Postgres can't store a zero byte
        !value.includes('\0'),
      defaultMessage: (args?: ValidationArguments) =>
        `${args?.property} must be 1 to ${max} characters long`,
    },
  });
}
