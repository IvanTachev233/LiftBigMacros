import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { createE2eApp } from './e2e-app';

const ALLOW_ORIGIN = 'access-control-allow-origin';

describe('Calls from the installed app (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    app = await createE2eApp();
  });

  afterAll(async () => {
    await app.close();
  });

  // What a web view asks before a request with a token or a JSON body
  const preflight = (origin: string, method = 'PATCH') =>
    request(app.getHttpServer())
      .options('/api/log-entries/any')
      .set('Origin', origin)
      .set('Access-Control-Request-Method', method)
      .set('Access-Control-Request-Headers', 'authorization,content-type');

  describe.each(['https://localhost', 'capacitor://localhost'])(
    'from %s',
    (origin) => {
      it.each(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'])(
        'accepts a preflight for %s with a token and a JSON body',
        async (method) => {
          const { headers } = await preflight(origin, method).expect(204);

          expect(headers[ALLOW_ORIGIN]).toBe(origin);
          expect(headers['access-control-allow-methods'].split(',')).toContain(
            method,
          );
          expect(
            headers['access-control-allow-headers'].toLowerCase().split(','),
          ).toEqual(expect.arrayContaining(['authorization', 'content-type']));
          // The session is a token the app sends itself, never a cookie
          expect(headers).not.toHaveProperty(
            'access-control-allow-credentials',
          );
        },
      );

      // Without the header the app can't tell a 401 from no connection, and
      // would never renew its session
      it('lets the app read answers, refusals included', async () => {
        const server = app.getHttpServer();
        const ok = await request(server)
          .get('/api/health')
          .set('Origin', origin)
          .expect(200);
        const noSession = await request(server)
          .get('/api/users/me')
          .set('Origin', origin)
          .expect(401);
        const badJson = await request(server)
          .post('/api/auth/login')
          .set('Origin', origin)
          .set('Content-Type', 'application/json')
          .send('{')
          .expect(400);

        for (const { headers } of [ok, noSession, badJson]) {
          expect(headers[ALLOW_ORIGIN]).toBe(origin);
        }
      });
    },
  );

  it.each([
    'https://example.com',
    'http://localhost',
    'https://localhost:8100',
    'http://localhost:4300',
    'https://localhost.example.com',
    'capacitor://example.com',
    'null',
  ])('does not accept %s', async (origin) => {
    const asked = await preflight(origin);
    const sent = await request(app.getHttpServer())
      .get('/api/health')
      .set('Origin', origin);

    expect(asked.headers).not.toHaveProperty(ALLOW_ORIGIN);
    expect(sent.headers).not.toHaveProperty(ALLOW_ORIGIN);
  });
});
