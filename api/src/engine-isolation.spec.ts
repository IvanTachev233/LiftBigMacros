import { join } from 'node:path';
import { importsLeaving, sourceFilesIn } from '../test/engine-isolation';

const ENGINE = join(__dirname, 'expenditure');

// The engine is a folder that imports nothing from the framework, the database
// or the rest of the API (plan review Q25), its specs and testing/ included.
describe('expenditure engine isolation', () => {
  it('finds the engine, specs and testing/ included', () => {
    const files = sourceFilesIn(ENGINE);

    expect(files).toEqual(
      expect.arrayContaining([
        join(ENGINE, 'day.ts'),
        join(ENGINE, 'day.spec.ts'),
        join(ENGINE, 'testing', 'history-generator.ts'),
      ]),
    );
  });

  it('imports nothing from outside its folder', () => {
    const leaving = sourceFilesIn(ENGINE).flatMap((file) =>
      importsLeaving(ENGINE, file),
    );

    expect(leaving).toEqual([]);
  });
});

describe('importsLeaving', () => {
  const check = (text: string, file = 'made-up.ts') =>
    importsLeaving(ENGINE, join(ENGINE, file), text);

  it.each([
    ['a package', `import { DataSource } from 'typeorm';`, 'typeorm'],
    ['a scoped package', `import '@nestjs/common';`, '@nestjs/common'],
    ['a node: built-in', `import fs from 'node:fs';`, 'node:fs'],
    ['a bare built-in', `import * as fs from 'fs';`, 'fs'],
    ['a type-only import', `import type { Pool } from 'pg';`, 'pg'],
    [
      'the rest of src',
      `import '../config/database.config';`,
      '../config/database.config',
    ],
    [
      'a sibling with the same start',
      `import '../expenditure-old/day';`,
      '../expenditure-old/day',
    ],
    ['an absolute path', `import '/tmp/day';`, '/tmp/day'],
    ['an export-from', `export { DataSource } from 'typeorm';`, 'typeorm'],
    [
      'an export-all',
      `export * from '../health/health.module';`,
      '../health/health.module',
    ],
    ['an import-equals', `import pg = require('pg');`, 'pg'],
    ['a require call', `const pg = require('pg');`, 'pg'],
    ['a dynamic import', `const load = () => import('rxjs');`, 'rxjs'],
    ['a template string', 'const load = () => import(`rxjs`);', 'rxjs'],
    [
      'a type from import()',
      `type D = import('typeorm').DataSource;`,
      'typeorm',
    ],
    ['a computed path', `const load = (n: string) => import(n);`, 'n'],
  ])('reports %s, naming the file and the specifier', (_, text, specifier) => {
    expect(check(text)).toEqual([`made-up.ts imports ${specifier}`]);
  });

  it('allows relative paths that stay in the folder', () => {
    expect(
      check(`
        import { addDays } from './day';
        import { createRandom } from './testing/seeded-random';
        export * from './day';
      `),
    ).toEqual([]);
    expect(check(`import '../day';`, 'testing/made-up.ts')).toEqual([]);
  });

  it('resolves relative paths from the file, not from the folder', () => {
    expect(check(`import '../day';`)).toEqual(['made-up.ts imports ../day']);
    expect(check(`import '../../main';`, 'testing/made-up.ts')).toEqual([
      'testing/made-up.ts imports ../../main',
    ]);
  });

  it('reports every bad import in a file, and none from comments or strings', () => {
    expect(
      check(`
        // import 'commented-out';
        const text = "import 'in-a-string'";
        import 'typeorm';
        import './day';
        import 'pg';
      `),
    ).toEqual(['made-up.ts imports typeorm', 'made-up.ts imports pg']);
  });
});
