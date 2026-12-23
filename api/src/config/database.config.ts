import { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';

// The repository root, next to docker-compose.yml, from src/config and from
// dist/config alike, whatever folder the API is started from
export const envFilePath = join(__dirname, '../../../.env');

// Variables already in the environment win. Without the file (production has
// none) this does nothing. Not process.loadEnvFile: it writes past the copy of
// process.env that jest gives the tests.
export function loadEnvironment(path: string): void {
  if (!existsSync(path)) return;
  for (const [name, value] of Object.entries(
    parseEnv(readFileSync(path, 'utf8')),
  )) {
    process.env[name] ??= value;
  }
}

// This file is read before Nest starts, and by the TypeORM CLI without Nest
loadEnvironment(envFilePath);

/**
 * Connection settings from DATABASE_URL, or else from DB_HOST/DB_PORT
 * (default: the compose database on localhost:5434) and DB_USERNAME,
 * DB_PASSWORD and DB_NAME, which have no default: a missing one throws.
 *
 * The schema changes only through migrations, in every environment: pending
 * ones run on startup unless RUN_MIGRATIONS=false, and nothing turns
 * synchronize on.
 *
 * In production the connection always uses TLS and verifies the server
 * certificate against Node's CAs, whatever DATABASE_URL says: pg lets TLS
 * parameters in a connection string replace the ssl option, so they are
 * removed from the URL first (productionUrl).
 */
export function databaseConfigFromEnv(
  env: NodeJS.ProcessEnv,
): TypeOrmModuleOptions {
  const production = env.NODE_ENV === 'production';
  const url =
    production && env.DATABASE_URL
      ? productionUrl(env.DATABASE_URL)
      : env.DATABASE_URL;
  return {
    type: 'postgres',
    url,
    host: url ? undefined : env.DB_HOST || 'localhost',
    // 5434 (Ivan, 2026-12-22), as in docker-compose.yml
    port: url ? undefined : parseInt(env.DB_PORT || '5434', 10),
    username: url ? undefined : required(env, 'DB_USERNAME'),
    password: url ? undefined : required(env, 'DB_PASSWORD'),
    database: url ? undefined : required(env, 'DB_NAME'),
    entities: [__dirname + '/../**/*.entity{.ts,.js}'],
    migrations: [__dirname + '/../migrations/*{.ts,.js}'],
    migrationsRun: env.RUN_MIGRATIONS !== 'false',
    synchronize: false,
    retryAttempts: 3,
    retryDelay: 3000,
    ssl: production ? { rejectUnauthorized: true } : false,
  };
}

// Connection string parameters pg-connection-string turns into TLS settings
// (ssl, sslmode, uselibpqcompat, and the certificate files).
const TLS_PARAMS = [
  'ssl',
  'sslmode',
  'sslcert',
  'sslkey',
  'sslrootcert',
  'uselibpqcompat',
];

// DATABASE_URL without its TLS parameters, so the ssl option decides. A URL
// that has none is returned as it is.
function productionUrl(databaseUrl: string): string {
  let url: URL;
  try {
    url = new URL(databaseUrl);
  } catch {
    // Never echo the value: it holds the password
    throw new Error('DATABASE_URL is not a valid URL');
  }
  const present = TLS_PARAMS.filter((name) => url.searchParams.has(name));
  if (present.length === 0) return databaseUrl;
  for (const name of present) url.searchParams.delete(name);
  return url.toString();
}

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name];
  if (!value) {
    throw new Error(`${name} must be set (or DATABASE_URL); see .env.example`);
  }
  return value;
}

export const databaseConfig = databaseConfigFromEnv(process.env);
