import type { FactoryProvider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/** Injects the switch as a boolean, read once when the API starts */
export const REGISTRATION_OPEN = Symbol('REGISTRATION_OPEN');

/**
 * Whether anyone can register, from REGISTRATION_OPEN: "true" or "false".
 * Unset or blank it is closed with NODE_ENV=production, so that a production
 * deploy that forgets it stays closed, and open everywhere else (name and
 * default: confirmed by Ivan, 2026-12-24). Any other value stops the API at
 * startup.
 */
export function registrationOpen(config: ConfigService): boolean {
  const value = config.get<string>('REGISTRATION_OPEN');
  if (!value?.trim()) return config.get<string>('NODE_ENV') !== 'production';
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw new Error(`REGISTRATION_OPEN must be true or false, not "${value}"`);
}

export const registrationOpenProvider: FactoryProvider<boolean> = {
  provide: REGISTRATION_OPEN,
  useFactory: registrationOpen,
  inject: [ConfigService],
};
