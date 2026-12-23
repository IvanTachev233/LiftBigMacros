import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { connectE2eDatabase } from './e2e-database';

// Boots the full AppModule on the e2e database, set up by the same function
// as main.ts. The schema is rebuilt from scratch every time.
export async function createE2eApp(): Promise<INestApplication<App>> {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(DataSource)
    .useFactory({ factory: () => connectE2eDatabase() })
    .compile();

  const app = moduleRef.createNestApplication<INestApplication<App>>();
  configureApp(app);
  // Listening on 127.0.0.1 ourselves: supertest would otherwise listen on
  // every interface and then call 127.0.0.1, where another local process
  // can hold the same port.
  await app.listen(0, '127.0.0.1');
  return app;
}
