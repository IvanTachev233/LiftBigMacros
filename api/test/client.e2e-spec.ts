import { INestApplication, Logger } from '@nestjs/common';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import request from 'supertest';
import { App } from 'supertest/types';
import { createE2eApp } from './e2e-app';

const INDEX_HTML = '<!doctype html><title>Made-up client</title>';
// Named as Angular's production build names its files
const HASHED_FILE = 'main.0123456789abcdef.js';

// A made-up client folder, not the real build. In the system's temporary
// folder because Express refuses to send a file whose full path has a folder
// starting with a dot, which a checkout can be under (a git worktree is).
function createClientDir(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'macros-client-'));
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), content);
  }
  return dir;
}

// The refresh token is readable by script, so no script but the app's own
// files may run (draft — Ivan to confirm)
const POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

describe('The built app beside the API (e2e)', () => {
  const clientDirBefore = process.env.CLIENT_DIR;
  let clientDir: string;
  let app: INestApplication<App>;

  beforeAll(async () => {
    clientDir = createClientDir({
      'index.html': INDEX_HTML,
      [HASHED_FILE]: 'console.log("made up");',
      'svg/add.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>',
      // Never part of a build; here to see that they would not be sent
      '.env': 'MADE_UP=hidden',
      '.git/config': 'hidden',
    });
    process.env.CLIENT_DIR = clientDir;
    app = await createE2eApp();
  });

  afterAll(async () => {
    process.env.CLIENT_DIR = clientDirBefore;
    await app.close();
    rmSync(clientDir, { recursive: true });
  });

  describe('app pages', () => {
    it.each(['/', '/index.html', '/trends', '/trends?range=30', '/apiary'])(
      'answers %s with index.html',
      async (path) => {
        const res = await request(app.getHttpServer())
          .get(path)
          .expect(200)
          .expect('Content-Type', /^text\/html/);

        expect(res.text).toBe(INDEX_HTML);
      },
    );

    it.each(['/', '/trends', `/${HASHED_FILE}`])(
      'sends the whole policy with %s',
      async (path) => {
        const res = await request(app.getHttpServer()).get(path).expect(200);

        expect(res.headers['content-security-policy']).toBe(POLICY);
      },
    );

    it('answers only GET with the app: POST /trends is a JSON 404', async () => {
      const res = await request(app.getHttpServer())
        .post('/trends')
        .expect(404)
        .expect('Content-Type', /^application\/json/);

      expect(res.body).toMatchObject({ message: 'Cannot POST /trends' });
    });

    // A new release must reach a browser that has the old page
    it.each(['/', '/trends'])('has %s checked on every load', async (path) => {
      const res = await request(app.getHttpServer()).get(path).expect(200);

      expect(res.headers['cache-control']).toBe('no-cache');
    });
  });

  describe('app files', () => {
    it('lets a file with a hash in its name be cached for a year', async () => {
      const res = await request(app.getHttpServer())
        .get(`/${HASHED_FILE}`)
        .expect(200)
        .expect('Content-Type', /javascript/);

      expect(res.headers['cache-control']).toBe(
        'public, max-age=31536000, immutable',
      );
    });

    it('has a file without a hash checked on every load', async () => {
      const res = await request(app.getHttpServer())
        .get('/svg/add.svg')
        .expect(200)
        .expect('Content-Type', /svg/);

      expect(res.headers['cache-control']).toBe('no-cache');
    });

    // An old page asking for a script the new release no longer has must not
    // get a page in its place (draft — Ivan to confirm)
    it.each(['/main.fedcba9876543210.js', '/svg/nope.svg', '/log/nope.js?v=1'])(
      'answers the missing file %s with a JSON 404, not the app',
      async (path) => {
        const res = await request(app.getHttpServer())
          .get(path)
          .expect(404)
          .expect('Content-Type', /^application\/json/);

        expect(res.body).toMatchObject({ message: `Cannot GET ${path}` });
        expect(res.text).not.toContain(clientDir);
      },
    );

    it('answers a dot file that exists with a JSON 404', async () => {
      const res = await request(app.getHttpServer())
        .get('/.env')
        .expect(404)
        .expect('Content-Type', /^application\/json/);

      expect(res.body).toMatchObject({ message: 'Cannot GET /.env' });
    });

    // The rule for files looks at the last part of a path only, and `config`
    // has no dot, so this is taken for an app route. The file is never sent.
    it('answers a file in a dot folder with index.html', async () => {
      const res = await request(app.getHttpServer())
        .get('/.git/config')
        .expect(200);

      expect(res.text).toBe(INDEX_HTML);
    });
  });

  describe('API paths', () => {
    it('still answers the health check', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/health')
        .expect(200);

      expect(res.body).toEqual({ status: 'ok' });
      expect(res.headers['cache-control']).toBe('no-store');
    });

    it.each(['/api', '/api/', '/api/nope', '/api/nope/deeper', '/API/nope'])(
      'answers the unknown path %s with a JSON 404, not the app',
      async (path) => {
        const res = await request(app.getHttpServer())
          .get(path)
          .expect(404)
          .expect('Content-Type', /^application\/json/);

        expect(res.body).toEqual({
          statusCode: 404,
          error: 'Not Found',
          message: `Cannot GET ${path}`,
        });
      },
    );

    // @nestjs/serve-static would make both a 404: the first if /api were in its
    // `exclude` list, the second because the error quotes the body and the
    // module takes any error naming ENOENT for a missing file
    it.each(['{"email":', 'ENOENT'])(
      'still answers the body %s, which is not JSON, with a 400',
      async (body) => {
        const res = await request(app.getHttpServer())
          .post('/api/auth/login')
          .set('Content-Type', 'application/json')
          .send(body)
          .expect(400)
          .expect('Content-Type', /^application\/json/);

        expect(res.body).toMatchObject({
          statusCode: 400,
          error: 'Bad Request',
        });
      },
    );
  });
});

// Local development: `ng serve` has the app, and the API has no built one
describe('Without a built app (e2e)', () => {
  const clientDirBefore = process.env.CLIENT_DIR;
  let clientDir: string;
  let app: INestApplication<App>;
  let log: jest.SpyInstance<void, [message: unknown, ...rest: unknown[]]>;

  beforeAll(async () => {
    clientDir = createClientDir({});
    process.env.CLIENT_DIR = clientDir;
    log = jest.spyOn(Logger.prototype, 'log');
    app = await createE2eApp();
  });

  afterAll(async () => {
    process.env.CLIENT_DIR = clientDirBefore;
    log.mockRestore();
    await app.close();
    rmSync(clientDir, { recursive: true });
  });

  it('says so in one line of the log', () => {
    const lines = log.mock.calls.filter(([message]) =>
      String(message).includes(clientDir),
    );
    expect(lines).toHaveLength(1);
  });

  it('serves the API', async () => {
    await request(app.getHttpServer()).get('/api/health').expect(200);
  });

  it.each(['/', '/trends'])(
    'answers %s with a JSON 404 that does not name the folder',
    async (path) => {
      const res = await request(app.getHttpServer())
        .get(path)
        .expect(404)
        .expect('Content-Type', /^application\/json/);

      expect(res.body).toMatchObject({ message: `Cannot GET ${path}` });
      expect(res.text).not.toContain(clientDir);
    },
  );
});

describe.each(['production', 'development'])(
  'The headers on every answer with NODE_ENV=%s (e2e)',
  (nodeEnv) => {
    const before = {
      NODE_ENV: process.env.NODE_ENV,
      CLIENT_DIR: process.env.CLIENT_DIR,
    };
    let clientDir: string;
    let app: INestApplication<App>;

    beforeAll(async () => {
      clientDir = createClientDir({
        'index.html': INDEX_HTML,
        [HASHED_FILE]: 'console.log("made up");',
      });
      Object.assign(process.env, { NODE_ENV: nodeEnv, CLIENT_DIR: clientDir });
      app = await createE2eApp();
    });

    afterAll(async () => {
      Object.assign(process.env, before);
      await app.close();
      rmSync(clientDir, { recursive: true });
    });

    const get = (path: string) => request(app.getHttpServer()).get(path);

    // The last three are answered before any controller is reached
    it.each<[string, number, () => request.Test]>([
      ['the app’s page', 200, () => get('/')],
      ['an app route', 200, () => get('/trends')],
      ['a static file', 200, () => get(`/${HASHED_FILE}`)],
      ['an API answer', 200, () => get('/api/health')],
      ['a refusal', 401, () => get('/api/users/me')],
      ['a missing file', 404, () => get('/main.fedcba9876543210.js')],
      [
        'a body that is not JSON',
        400,
        () =>
          request(app.getHttpServer())
            .post('/api/auth/login')
            .set('Content-Type', 'application/json')
            .send('{'),
      ],
      [
        'a preflight from the installed app',
        204,
        () =>
          request(app.getHttpServer())
            .options('/api/log-entries/any')
            .set('Origin', 'https://localhost')
            .set('Access-Control-Request-Method', 'PATCH'),
      ],
    ])('are on %s', async (_answer, status, ask) => {
      const { headers } = await ask().expect(status);

      expect(headers['x-content-type-options']).toBe('nosniff');
      expect(headers['referrer-policy']).toBe('no-referrer');
      // Elsewhere it could hold a browser to HTTPS on a host without it
      expect(headers['strict-transport-security']).toBe(
        nodeEnv === 'production' ? 'max-age=31536000' : undefined,
      );
    });
  },
);
