import { INestApplication } from '@nestjs/common';

// What must be the same in production and in the e2e tests: main.ts and
// test/e2e-app.ts both call this before the app listens.
export function configureApp(app: INestApplication): void {
  // The built app is served from the same address (plan review Q24)
  app.setGlobalPrefix('api');
}
