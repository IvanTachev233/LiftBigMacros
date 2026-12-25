import { Transform, Type as Nested } from 'class-transformer';
import type { Type } from '@nestjs/common';
import { ValidateBy, ValidateNested } from 'class-validator';

const isObject = (value: unknown) =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const all =
  (...decorators: PropertyDecorator[]): PropertyDecorator =>
  (target, property) => {
    for (const decorate of decorators) decorate(target, property);
  };

/**
 * One object with its own checks. ValidateNested walks into a list, passing
 * one of good objects, and says nothing about a missing value. So anything but
 * an object becomes null, which it refuses, and nothing at all is refused here.
 */
export function IsNested(dto: () => Type<object>): PropertyDecorator {
  const message = '$property must be an object';
  return all(
    Nested(dto),
    Transform(({ value }: { value: unknown }) =>
      value === undefined || isObject(value) ? value : null,
    ),
    ValidateNested({ message }),
    ValidateBy(
      {
        name: 'isGiven',
        validator: { validate: (value: unknown) => value !== undefined },
      },
      { message },
    ),
  );
}

/**
 * A list of up to `most` objects with their own checks. An element that is not
 * an object is checked as one with nothing in it: the messages then name its
 * place in the list, and a list inside the list is not walked into. With a
 * `least`, a list that is too short or left out is refused as well.
 */
export function IsNestedList(
  dto: () => Type<object>,
  most: number,
  least = 0,
): PropertyDecorator {
  const size = least > 0 ? `${least} to ${most}` : `at most ${most}`;
  const message = `$property must be a list of ${size}`;
  return all(
    Nested(dto),
    Transform(({ value }: { value: unknown }) =>
      Array.isArray(value)
        ? value.map((item: unknown) => (isObject(item) ? item : new (dto())()))
        : value,
    ),
    // Refuses text, numbers and null; the next check, what is left
    ValidateNested({ message }),
    ValidateBy(
      {
        name: 'isListOfSize',
        validator: {
          validate: (value: unknown) => {
            if (value === undefined) return least === 0;
            if (!Array.isArray(value)) return !isObject(value);
            return value.length >= least && value.length <= most;
          },
        },
      },
      { message },
    ),
  );
}
