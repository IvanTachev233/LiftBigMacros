import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { createE2eApp } from './e2e-app';

describe('Global prefix (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    app = await createE2eApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('serves the API under /api only', async () => {
    await request(app.getHttpServer()).get('/api/health').expect(200);
    await request(app.getHttpServer()).get('/health').expect(404);
  });

  it('answers an unknown API path with a JSON 404', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/nope')
      .expect(404)
      .expect('Content-Type', /^application\/json/);

    expect(res.body).toMatchObject({ statusCode: 404, error: 'Not Found' });
  });
});
