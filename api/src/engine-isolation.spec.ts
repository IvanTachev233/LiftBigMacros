import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  importsLeaving,
  importsOfTesting,
  sourceFilesIn,
} from '../test/engine-isolation';

const SRC = __dirname;
const ENGINE = join(SRC, 'expenditure');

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

// testing/ folders hold what only tests need (generators, fixtures); the build
// leaves them out
describe('testing/ folders', () => {
  it('are used only from specs and testing/ itself, in all of src', () => {
    const files = sourceFilesIn(SRC);
    expect(files).toEqual(
      expect.arrayContaining([
        join(SRC, 'main.ts'),
        join(SRC, 'auth', 'auth.service.ts'),
        join(ENGINE, 'day.ts'),
      ]),
    );

    expect(files.flatMap((file) => importsOfTesting(SRC, file))).toEqual([]);
  });
});

describe('sourceFilesIn', () => {
  it('finds every kind of TypeScript and JavaScript file, and nothing else', () => {
    const folder = mkdtempSync(join(tmpdir(), 'macros-engine-'));
    const code = ['a.ts', 'b.tsx', 'c.mts', 'd.cts', 'e.js', 'f.mjs', 'g.cjs'];
    try {
      mkdirSync(join(folder, 'testing'));
      for (const name of [...code, 'testing/h.ts', 'notes.md', 'data.json']) {
        writeFileSync(join(folder, name), '');
      }

      expect(sourceFilesIn(folder).sort()).toEqual(
        [...code, 'testing/h.ts'].map((name) => join(folder, name)),
      );
    } finally {
      rmSync(folder, { recursive: true });
    }
  });
});

describe('importsOfTesting', () => {
  const check = (text: string, file = 'expenditure/made-up.ts') =>
    importsOfTesting(SRC, join(SRC, file), text);

  it.each([
    ['an import', `import { a } from './testing/a';`, './testing/a'],
    [
      'a type-only import',
      `import type { A } from './testing/a';`,
      './testing/a',
    ],
    ['the folder itself', `export * from './testing';`, './testing'],
    ['a require call', `const a = require('./testing/a');`, './testing/a'],
    [
      'a detour',
      `import '../expenditure/testing/a';`,
      '../expenditure/testing/a',
    ],
  ])('reports %s', (_, text, specifier) => {
    expect(check(text)).toEqual([
      `expenditure/made-up.ts imports ${specifier}`,
    ]);
  });

  it('reports it from any folder, and from src itself', () => {
    const text = `import '../expenditure/testing/a';`;
    for (const file of ['auth/made-up.ts', 'history-report/made-up.ts']) {
      expect(check(text, file)).toEqual([
        `${file} imports ../expenditure/testing/a`,
      ]);
    }
    expect(check(`import './expenditure/testing/a';`, 'made-up.ts')).toEqual([
      'made-up.ts imports ./expenditure/testing/a',
    ]);
    expect(check(`import '../testing/a';`, 'auth/dto/made-up.ts')).toEqual([
      'auth/dto/made-up.ts imports ../testing/a',
    ]);
  });

  it('allows it in specs and inside testing/', () => {
    const text = `import './testing/a'; import '../expenditure/testing/a';`;
    expect(check(text, 'auth/made-up.spec.ts')).toEqual([]);
    expect(check(text, 'auth/made-up.targets.spec.ts')).toEqual([]);
    expect(check(text, 'auth/testing/made-up.ts')).toEqual([]);
  });

  it('allows other files, and packages with such a name', () => {
    expect(check(`import './day'; import './testing-notes';`)).toEqual([]);
    expect(check(`import '@nestjs/testing';`)).toEqual([]);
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
