import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { databaseConfig } from '../src/config/database.config';
import { createE2eApp } from './e2e-app';
import {
  connectE2eDatabase,
  E2E_DATABASE,
  e2eDataSourceOptions,
} from './e2e-database';

describe('Database (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    app = await createE2eApp();
  });

  afterAll(async () => {
    await app.close();
  });

  const tableExists = async (name: string): Promise<boolean> => {
    const rows: { found: string | null }[] = await app
      .get(DataSource)
      .query('SELECT to_regclass($1) AS found', [`public.${name}`]);
    return rows[0].found !== null;
  };

  it('is the e2e database, built by the API migrations and never synced', async () => {
    const dataSource = app.get(DataSource);
    const rows: { name: string }[] = await dataSource.query(
      'SELECT current_database() AS name',
    );

    expect(rows[0].name).toBe(E2E_DATABASE);
    // The migration runner's own record: one row for each migration it ran.
    // Checked before showMigrations, which creates the table when missing
    expect(await tableExists('migrations')).toBe(true);
    const ran: unknown[] = await dataSource.query('SELECT * FROM migrations');
    expect(ran).toHaveLength(dataSource.migrations.length);
    // True would mean some migration has not run
    expect(await dataSource.showMigrations()).toBe(false);
    expect(dataSource.options.migrations).toEqual(databaseConfig.migrations);
    expect(dataSource.options.migrationsRun).toBe(true);
    expect(dataSource.options.synchronize).toBe(false);
    expect(databaseConfig.synchronize).toBe(false);
  });

  it('starts every app from an empty schema', async () => {
    await app.get(DataSource).query('CREATE TABLE left_over (id int)');
    expect(await tableExists('left_over')).toBe(true);
    await app.close();

    app = await createE2eApp();

    expect(await tableExists('left_over')).toBe(false);
  });

  describe('guard against wiping another database', () => {
    const previousUrl = process.env.DATABASE_URL;

    afterEach(() => {
      if (previousUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = previousUrl;
    });

    it('refuses any other database name', async () => {
      await expect(
        connectE2eDatabase({
          ...e2eDataSourceOptions(),
          database: 'not_the_e2e_database',
        }),
      ).rejects.toThrow('e2e must not run against not_the_e2e_database');
    });

    it('refuses a connection url, whatever the database name', async () => {
      await expect(
        connectE2eDatabase({
          ...e2eDataSourceOptions(),
          url: 'postgres://user:password@localhost/other',
        }),
      ).rejects.toThrow('e2e must not run against a connection url');
    });

    it('refuses to run when DATABASE_URL is set', () => {
      process.env.DATABASE_URL = 'postgres://user:password@localhost/other';

      expect(() => e2eDataSourceOptions()).toThrow('Unset DATABASE_URL');
    });
  });
});
