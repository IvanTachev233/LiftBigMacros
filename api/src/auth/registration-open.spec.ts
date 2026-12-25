import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import {
  REGISTRATION_OPEN,
  registrationOpen,
  registrationOpenProvider,
} from './registration-open';

const config = (env: Record<string, string>) =>
  ({ get: (key: string) => env[key] }) as unknown as ConfigService;

const PRODUCTION = { NODE_ENV: 'production' };
const ELSEWHERE: Record<string, string>[] = [
  {},
  { NODE_ENV: 'development' },
  { NODE_ENV: 'test' },
];

describe('registrationOpen', () => {
  it('is closed in production when unset or blank', () => {
    expect(registrationOpen(config(PRODUCTION))).toBe(false);
    for (const blank of ['', '  ', '\n']) {
      const env = { ...PRODUCTION, REGISTRATION_OPEN: blank };
      expect(registrationOpen(config(env))).toBe(false);
    }
  });

  it('is open everywhere else when unset or blank', () => {
    for (const elsewhere of ELSEWHERE) {
      expect(registrationOpen(config(elsewhere))).toBe(true);
      for (const blank of ['', '  ', '\n']) {
        const env = { ...elsewhere, REGISTRATION_OPEN: blank };
        expect(registrationOpen(config(env))).toBe(true);
      }
    }
  });

  it('follows a set value in every environment', () => {
    for (const env of [PRODUCTION, ...ELSEWHERE]) {
      const set = (value: string) =>
        registrationOpen(config({ ...env, REGISTRATION_OPEN: value }));
      expect(set('true')).toBe(true);
      expect(set('false')).toBe(false);
    }
  });

  it('rejects anything else in every environment', () => {
    for (const env of [PRODUCTION, ...ELSEWHERE]) {
      for (const value of ['yes', '0', 'TRUE', 'false;', ' true', 'false\n']) {
        expect(() =>
          registrationOpen(config({ ...env, REGISTRATION_OPEN: value })),
        ).toThrow(`REGISTRATION_OPEN must be true or false, not "${value}"`);
      }
    }
  });

  it('is read when the module starts, which a bad value stops', async () => {
    const start = (env: Record<string, string>) =>
      Test.createTestingModule({
        providers: [
          registrationOpenProvider,
          { provide: ConfigService, useValue: config(env) },
        ],
      }).compile();

    const module = await start({ REGISTRATION_OPEN: 'false' });
    expect(module.get(REGISTRATION_OPEN)).toBe(false);
    await expect(start({ REGISTRATION_OPEN: 'off' })).rejects.toThrow(
      /REGISTRATION_OPEN/,
    );
  });
});
