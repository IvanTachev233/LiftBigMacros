import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  // Cloud Run sets PORT; 3100 (Ivan, 2026-12-22) leaves LiftBig's 3000
  // free on the same machine
  const port = process.env.PORT || 3100;
  await app.listen(port, '0.0.0.0');
}
void bootstrap();
