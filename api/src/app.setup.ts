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
import type { NextFunction, Request, Response } from 'express';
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

// On every answer: a browser takes a file for the type it is sent as and
// nothing else, and tells no other site which page a link was on.
const HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

// A browser that has seen this calls the host over HTTPS only, for a year after
// its last visit. It can't be taken back sooner than the browser comes again, so
// it is for this host alone, without `includeSubDomains`, and for production
// only. (Values: draft — Ivan to confirm)
const HTTPS_ONLY = { 'Strict-Transport-Security': 'max-age=31536000' };

// What must be the same in production and in the e2e tests: main.ts and
// test/e2e-app.ts both call this before the app listens.
export function configureApp(app: INestApplication): void {
  const production = process.env.NODE_ENV === 'production';
  const headers = { ...HEADERS, ...(production && HTTPS_ONLY) };
  // First, as a preflight and a body that is not JSON are answered on the way
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.set(headers);
    next();
  });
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
