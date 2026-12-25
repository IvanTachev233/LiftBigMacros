import {
  ArgumentsHost,
  Catch,
  HttpException,
  HttpStatus,
  INestApplication,
  Logger,
  ValidationPipe,
  type ValidationPipeOptions,
} from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { QueryFailedError } from 'typeorm';

/**
 * Logs a failed query by its error name, database code and text, which has
 * placeholders for the values. Nest would log the whole error: the values
 * (addresses, password hashes) and the database's message, which can repeat
 * them. The caller gets the 500 Nest gives for any unexpected error.
 */
@Catch(QueryFailedError)
class QueryFailedFilter extends BaseExceptionFilter {
  private readonly databaseLogger = new Logger('Database');

  catch(error: QueryFailedError, host: ArgumentsHost): void {
    const { code } = error.driverError as { code?: string };
    this.databaseLogger.error(
      `${error.name} (${code ?? 'no code'}): ${error.query}`,
    );
    const statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    const body = { statusCode, message: 'Internal server error' };
    super.catch(new HttpException(body, statusCode), host);
  }
}

// Bodies are checked against their DTO; fields it doesn't name are dropped.
// Also used by test/validation-messages.ts
export const VALIDATION: ValidationPipeOptions = {
  whitelist: true,
  transform: true,
};

// Where the installed app's pages run, by Capacitor's defaults: Android, then
// iOS (ADR 0007). Any other Capacitor app has the same two, so this is no proof
// of who calls: that is the token, which the app sends itself. No cookies, so
// no credentials. The web build is served from the API's own address and needs
// no entry.
const NATIVE_ORIGINS = ['https://localhost', 'capacitor://localhost'];

// What must be the same in production and in the e2e tests: main.ts and
// test/e2e-app.ts both call this before the app listens.
export function configureApp(app: INestApplication): void {
  // The built app is served from the same address (plan review Q24)
  app.setGlobalPrefix('api');
  app.enableCors({
    origin: NATIVE_ORIGINS,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Authorization', 'Content-Type'],
    // Two hours, the longest Chrome keeps an answer, so that a request doesn't
    // cost a second one to ask first (draft — Ivan to confirm)
    maxAge: 7200,
  });
  app.useGlobalPipes(new ValidationPipe(VALIDATION));
  app.useGlobalFilters(new QueryFailedFilter(app.getHttpAdapter()));
}
