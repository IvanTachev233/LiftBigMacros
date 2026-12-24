import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { SaveWeighInDto } from './weigh-in.dto';

const messagesFor = async (body: object) =>
  (await validate(plainToInstance(SaveWeighInDto, body))).flatMap((error) =>
    Object.values(error.constraints ?? {}),
  );

const LIMITS = 'A weigh-in is between 20 and 400 kg';
const DECIMALS = 'A weigh-in is a number with at most one decimal place';

describe('SaveWeighInDto', () => {
  it.each([20, 20.1, 73, 82.4, 399.9, 400])('accepts %d kg', async (kg) => {
    expect(await messagesFor({ weightKg: kg })).toEqual([]);
  });

  it.each([19.9, 400.1, 0, -80, 4000])('refuses %d kg', async (kg) => {
    expect(new Set(await messagesFor({ weightKg: kg }))).toEqual(
      new Set([LIMITS]),
    );
  });

  it.each([82.45, 82.401])(
    'refuses %d kg, with more than one decimal place',
    async (kg) => {
      expect(await messagesFor({ weightKg: kg })).toEqual([DECIMALS]);
    },
  );

  it.each([
    ['text', '82.4'],
    ['a list', [82.4]],
    ['true', true],
    ['null', null],
    ['nothing', undefined],
    ['not a number', Number.NaN],
    ['infinity', Number.POSITIVE_INFINITY],
    // JavaScript writes these with an exponent and no decimal point
    ['a tiny number', 0.0000001],
    ['a tiny number below 0', -1e-7],
  ])('refuses %s', async (_, weightKg) => {
    expect(await messagesFor({ weightKg })).toContain(DECIMALS);
  });

  it.each([undefined, null, '82.4', [82.4], 19.9, 400.1, 500.55])(
    'says nothing twice about %p',
    async (weightKg) => {
      const messages = await messagesFor({ weightKg });
      expect(messages).toEqual([...new Set(messages)]);
    },
  );

  it('says only what a weigh-in is when there is no number', async () => {
    expect(await messagesFor({})).toEqual([DECIMALS]);
  });
});
