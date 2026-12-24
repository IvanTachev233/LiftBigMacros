import { ValidateBy, ValidationArguments } from 'class-validator';

/**
 * A number from `min` to `max`, both included. One check with one message,
 * where Min and Max would each repeat it. It says nothing about a value that
 * is not a number: IsDecimal, next to it, does.
 */
export function IsBetween(
  min: number,
  max: number,
  message?: string,
): PropertyDecorator {
  return ValidateBy({
    name: 'isBetween',
    validator: {
      validate: (value: unknown) =>
        typeof value !== 'number' || (value >= min && value <= max),
      defaultMessage: (args?: ValidationArguments) =>
        message ?? `${args?.property} must be between ${min} and ${max}`,
    },
  });
}
