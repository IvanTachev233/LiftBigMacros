import { ValidateBy, ValidationArguments } from 'class-validator';

/** Whether a field has a value: null counts as left out */
export const given = (value: unknown) => value !== undefined && value !== null;

/**
 * One of two fields, and not both. Goes on a field that is always checked:
 * IsOptional on the two themselves would skip it when they are left out.
 */
export function HasExactlyOne(first: string, second: string) {
  return ValidateBy({
    name: 'hasExactlyOne',
    validator: {
      validate: (_: unknown, args?: ValidationArguments) => {
        const dto = args?.object as Record<string, unknown>;
        return given(dto[first]) !== given(dto[second]);
      },
      defaultMessage: () => `${first} or ${second} must be given, not both`,
    },
  });
}
