import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { SaveNutrientTargetDto } from './nutrient-target.dto';

const messagesFor = (body: object) =>
  validateSync(plainToInstance(SaveNutrientTargetDto, body)).flatMap(
    ({ constraints }) => Object.values(constraints ?? {}),
  );

const KIND = 'A target is to reach at least, to stay below, or no target';
const DECIMALS = 'The amount is a number with at most 3 decimal places';
const LIMIT = 'The amount is above 0 and at most 100,000';

describe('SaveNutrientTargetDto', () => {
  it.each([
    { kind: 'MIN', amount: 14 },
    { kind: 'MAX', amount: 0.001 },
    { kind: 'MIN', amount: 100_000 },
    { kind: 'NONE' },
    { kind: 'NONE', amount: null },
    // It isn't kept
    { kind: 'NONE', amount: 14 },
  ])('takes %j', (body) => {
    expect(messagesFor(body)).toEqual([]);
  });

  it.each([
    [{ kind: 'MIN' }, DECIMALS],
    [{ kind: 'MIN', amount: null }, DECIMALS],
    [{ kind: 'MIN', amount: '14' }, DECIMALS],
    [{ kind: 'MIN', amount: 1.0005 }, DECIMALS],
    [{ kind: 'MAX', amount: 0 }, LIMIT],
    [{ kind: 'MAX', amount: -1 }, LIMIT],
    [{ kind: 'MAX', amount: 100_001 }, LIMIT],
    [{ kind: 'ABOUT', amount: 14 }, KIND],
    [{ amount: 14 }, KIND],
  ])('refuses %j', (body, message) => {
    expect(messagesFor(body)).toContain(message);
  });
});
