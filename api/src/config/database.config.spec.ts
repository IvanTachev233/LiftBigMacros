import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { PostgresConnectionOptions } from 'typeorm/driver/postgres/PostgresConnectionOptions';
import {
  databaseConfigFromEnv,
  envFilePath,
  loadEnvironment,
} from './database.config';

const local = {
  DB_USERNAME: 'local-user',
  DB_PASSWORD: 'local-password',
  DB_NAME: 'local-db',
};
const config = (env: NodeJS.ProcessEnv) =>
  databaseConfigFromEnv(env) as PostgresConnectionOptions;

describe('envFilePath', () => {
  it('is next to docker-compose.yml at the repository root', () => {
    expect(existsSync(join(dirname(envFilePath), 'docker-compose.yml'))).toBe(
      true,
    );
  });
});

describe('loadEnvironment', () => {
  const folder = mkdtempSync(join(tmpdir(), 'macros-env-'));
  const file = join(folder, 'settings');

  afterEach(() => {
    delete process.env.MACROS_TEST_SET;
    delete process.env.MACROS_TEST_UNSET;
  });

  afterAll(() => {
    rmSync(folder, { recursive: true });
  });

  it('does nothing when the file is not there, as in production', () => {
    const before = { ...process.env };

    expect(() => loadEnvironment(join(folder, 'missing'))).not.toThrow();

    expect({ ...process.env }).toEqual(before);
  });

  it('fills in what the environment lacks and keeps what it has', () => {
    writeFileSync(file, 'MACROS_TEST_SET=file\nMACROS_TEST_UNSET=file\n');
    process.env.MACROS_TEST_SET = 'environment';

    loadEnvironment(file);

    expect(process.env.MACROS_TEST_SET).toBe('environment');
    expect(process.env.MACROS_TEST_UNSET).toBe('file');
  });
});

describe('databaseConfigFromEnv', () => {
  it('uses the DB_* values, with host and port defaulting to the compose database', () => {
    expect(config(local)).toMatchObject({
      host: 'localhost',
      port: 5434,
      username: 'local-user',
      password: 'local-password',
      database: 'local-db',
    });
    expect(
      config({ ...local, DB_HOST: 'postgres', DB_PORT: '5432' }),
    ).toMatchObject({ host: 'postgres', port: 5432 });
  });

  it('stops without a user, password or database name, naming the variable', () => {
    for (const name of ['DB_USERNAME', 'DB_PASSWORD', 'DB_NAME']) {
      expect(() => config({ ...local, [name]: undefined })).toThrow(
        `${name} must be set (or DATABASE_URL); see .env.example`,
      );
      expect(() => config({ ...local, [name]: '' })).toThrow(name);
    }
  });

  it('needs no DB_* values with DATABASE_URL', () => {
    expect(config({ DATABASE_URL: 'postgres://u:p@db/x' })).toMatchObject({
      url: 'postgres://u:p@db/x',
      host: undefined,
      username: undefined,
      password: undefined,
      database: undefined,
    });
  });

  describe('schema handling (migrations only)', () => {
    it('runs migrations by default, in any NODE_ENV', () => {
      for (const NODE_ENV of [undefined, 'development', 'test', 'production']) {
        expect(config({ ...local, NODE_ENV }).migrationsRun).toBe(true);
      }
    });

    it('never syncs, whatever the environment says', () => {
      for (const NODE_ENV of [undefined, 'development', 'test', 'production']) {
        for (const TYPEORM_SYNC of [undefined, 'true', '1']) {
          expect(
            config({
              ...local,
              NODE_ENV,
              TYPEORM_SYNC,
              TYPEORM_SYNCHRONIZE: TYPEORM_SYNC,
              RUN_MIGRATIONS: 'false',
            }).synchronize,
          ).toBe(false);
        }
      }
    });

    it('skips migrations only with RUN_MIGRATIONS=false', () => {
      expect(config({ ...local, RUN_MIGRATIONS: 'false' }).migrationsRun).toBe(
        false,
      );
      for (const RUN_MIGRATIONS of ['true', 'False', '0', '']) {
        expect(config({ ...local, RUN_MIGRATIONS }).migrationsRun).toBe(true);
      }
    });
  });

  describe('TLS', () => {
    // What pg ends up using: TypeORM passes url as connectionString and ssl
    // as is (PostgresDriver.createPool), and pg lets TLS parameters in the
    // connection string replace the ssl option. pg ships no types for it.
    const ConnectionParameters = jest.requireActual<
      new (config: object) => {
        host: string;
        user: string;
        password: string;
        database: string;
        ssl: unknown;
      }
    >('pg/lib/connection-parameters');
    const effective = (env: NodeJS.ProcessEnv) => {
      const { url, ssl } = config(env);
      return new ConnectionParameters({ connectionString: url, ssl });
    };
    const production = (DATABASE_URL: string) => ({
      NODE_ENV: 'production',
      DATABASE_URL,
    });
    const neon =
      'postgresql://app:p%40ss@ep-x.eu-central-1.aws.neon.tech/macros';

    it('verifies the server certificate in production when the URL names no TLS mode', () => {
      expect(effective(production(neon)).ssl).toEqual({
        rejectUnauthorized: true,
      });
    });

    it('verifies it in production with DB_* values too', () => {
      expect(config({ ...local, NODE_ENV: 'production' }).ssl).toEqual({
        rejectUnauthorized: true,
      });
    });

    it.each([
      'sslmode=disable',
      'sslmode=no-verify',
      'sslmode=prefer',
      'sslmode=require',
      'sslmode=verify-full',
      'sslmode=require&uselibpqcompat=true',
      'sslmode=prefer&uselibpqcompat=true',
      'ssl=0',
      'ssl=false',
      'sslrootcert=/tmp/none.crt',
    ])('verifies it in production whatever the URL says (%s)', (query) => {
      expect(effective(production(`${neon}?${query}`)).ssl).toEqual({
        rejectUnauthorized: true,
      });
    });

    it('keeps the credentials and the other URL parameters', () => {
      const env = production(
        `${neon}?sslmode=require&channel_binding=require&application_name=api`,
      );
      expect(effective(env)).toMatchObject({
        host: 'ep-x.eu-central-1.aws.neon.tech',
        user: 'app',
        password: 'p@ss',
        database: 'macros',
      });
      expect(new URL(config(env).url as string).searchParams.toString()).toBe(
        'channel_binding=require&application_name=api',
      );
    });

    it('passes a production URL without TLS parameters through unchanged', () => {
      const url = `${neon}?channel_binding=require`;
      expect(config(production(url)).url).toBe(url);
    });

    it('stops on a malformed production URL without repeating it', () => {
      const env = production('postgresql://app:secret@:not a url');
      expect(() => config(env)).toThrow('DATABASE_URL is not a valid URL');
      expect(() => config(env)).not.toThrow(/secret/);
    });

    it('leaves TLS off locally and the URL as given', () => {
      const url = `${neon}?sslmode=require`;
      expect(config({ DATABASE_URL: url }).url).toBe(url);
      expect(config(local).ssl).toBe(false);
      expect(effective({ DATABASE_URL: neon }).ssl).toBe(false);
    });
  });
});
