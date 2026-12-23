import type { ConfigService } from '@nestjs/config';

// The value in .env.example, which anyone can read; production refuses it
export const PUBLIC_JWT_SECRET = 'local-only-jwt-secret';

/**
 * The secret that signs access tokens and email codes, from JWT_SECRET; the
 * only place that reads it. Missing or blank stops the API at startup in
 * every environment, and so does the public value with NODE_ENV=production.
 * A set value is used exactly as given.
 */
export function jwtSecret(config: ConfigService): string {
  const secret = config.get<string>('JWT_SECRET');
  const trimmed = secret?.trim();
  if (!secret || !trimmed) {
    throw new Error(
      'JWT_SECRET must be set (e.g. openssl rand -base64 48 in .env)',
    );
  }
  if (
    trimmed === PUBLIC_JWT_SECRET &&
    config.get<string>('NODE_ENV') === 'production'
  ) {
    throw new Error(
      'JWT_SECRET must not be the public value from .env.example when NODE_ENV=production',
    );
  }
  return secret;
}
