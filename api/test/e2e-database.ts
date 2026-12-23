import { DataSource } from 'typeorm';
import { PostgresConnectionOptions } from 'typeorm/driver/postgres/PostgresConnectionOptions';
import { databaseConfig } from '../src/config/database.config';

export const E2E_DATABASE = 'liftbig_macros_e2e';

// Same server as local dev (DB_* variables, defaults to the postgres
// container on 5434), with the database swapped.
function serverOptions(database: string): PostgresConnectionOptions {
  if (process.env.DATABASE_URL) {
    throw new Error('Unset DATABASE_URL to run e2e tests on local postgres');
  }
  const { host, port, username, password } =
    databaseConfig as PostgresConnectionOptions;
  return { type: 'postgres', host, port, username, password, database };
}

// Creates the e2e database when it is missing.
export async function ensureE2eDatabase(): Promise<void> {
  const admin = new DataSource(serverOptions('postgres'));
  await admin.initialize();
  try {
    const rows: unknown[] = await admin.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [E2E_DATABASE],
    );
    if (rows.length === 0) {
      await admin.query(`CREATE DATABASE "${E2E_DATABASE}"`);
    }
  } finally {
    await admin.destroy();
  }
}

// The API's entities on the e2e database, rebuilt from scratch on connect by
// the migrations, as in production (never synchronize): TypeORM drops the
// schema, then runs every migration on the empty database.
export function e2eDataSourceOptions(): PostgresConnectionOptions {
  return {
    ...serverOptions(E2E_DATABASE),
    entities: databaseConfig.entities,
    migrations: databaseConfig.migrations,
    synchronize: false,
    dropSchema: true,
    migrationsRun: true,
  };
}

// Connecting drops the schema, so anything but the e2e database is refused
// before a connection is made. A url would win over the database name.
export async function connectE2eDatabase(
  options: PostgresConnectionOptions = e2eDataSourceOptions(),
): Promise<DataSource> {
  if (options.url) {
    throw new Error('e2e must not run against a connection url');
  }
  if (options.database !== E2E_DATABASE) {
    throw new Error(`e2e must not run against ${options.database}`);
  }
  return new DataSource(options).initialize();
}
