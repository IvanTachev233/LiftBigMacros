import {
  BadRequestException,
  Logger,
  Module,
  NestModule,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpAdapterHost } from '@nestjs/core';
import {
  ServeStaticModule,
  ServeStaticModuleOptions,
} from '@nestjs/serve-static';
import type { NextFunction, Request, Response } from 'express';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

// `client` next to dist: /app/client in the image. From src it is api/client,
// which doesn't exist: in development `ng serve` has the app.
const DEFAULT_CLIENT_DIR = join(__dirname, '../../client');

// The app keeps its refresh token where script can read it, so only the app's
// own script files may run: no inline script, none from another address.
// Ionic sets inline styles. Values: draft — Ivan to confirm.
const CONTENT_SECURITY_POLICY = [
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

// main.0123456789abcdef.js: the Angular build puts a hash of the content in
// the name, so a file under such a name never changes
const HASHED_FILE = /\.[0-9a-f]{16}\.\w+$/;

// The paths answered with index.html: all but /api and what is under it, and
// paths whose last part has a dot. Those are files, and a missing one is a 404
// (draft — Ivan to confirm); app routes have no dot.
// Not the module's `exclude`: on an excluded path it turns every error raised
// before a controller, such as a body that is not JSON, into a 404. Without it
// the module still does so for an error whose text holds the word ENOENT. A
// body that is not JSON can hold it, which badJsonIsBadRequest below takes care
// of. Two cases stay as they are, both on malformed requests and both a 404
// where the API alone answers 415 and 400: an unsupported charset with that
// word in its name, and a route parameter with it that can't be decoded.
const APP_ROUTES = /^(?!\/api(\/|$)).*\/[^/.]*$/i;

/**
 * Serves the built app from CLIENT_DIR (default: `client` next to dist). When
 * that folder has no index.html the API starts all the same and serves /api
 * only, as in development (draft — Ivan to confirm).
 *
 * No folder in its full path may have a name that starts with a dot: Express
 * takes such a path for a hidden file and refuses to send it, so app routes
 * would be 404s.
 */
function clientOptions(config: ConfigService): ServeStaticModuleOptions[] {
  const rootPath = resolve(
    config.get<string>('CLIENT_DIR') || DEFAULT_CLIENT_DIR,
  );
  // Without this check every page would be a 404 that names the missing file
  if (!existsSync(join(rootPath, 'index.html'))) {
    new Logger('Client').log(`No built app in ${rootPath}: serving /api only`);
    return [];
  }
  return [
    {
      rootPath,
      renderPath: APP_ROUTES,
      serveStaticOptions: { setHeaders },
    },
  ];
}

// The policy goes with every file, as an SVG opened by itself is a page too.
// `no-cache` lets the browser keep a copy but check it on every load, so a new
// release is seen at once. Times: draft — Ivan to confirm.
function setHeaders(res: Response, path: string): void {
  res.setHeader('Content-Security-Policy', CONTENT_SECURITY_POLICY);
  res.setHeader(
    'Cache-Control',
    HASHED_FILE.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache',
  );
}

// The answer Nest gives to a body that is not JSON, given before the static
// module sees the error: it answers any error whose text has ENOENT in it with a
// 404, and this one quotes the body. It lets Nest's own exceptions through.
function badJsonIsBadRequest(
  error: unknown,
  _req: Request,
  _res: Response,
  next: NextFunction,
): void {
  // Only with the 400 the body parser sets, as in Nest: any other SyntaxError is
  // ours, and its text is not for the caller
  const badJson =
    error instanceof SyntaxError && 'status' in error && error.status === 400;
  next(badJson ? new BadRequestException(error.message) : error);
}

@Module({
  imports: [
    ServeStaticModule.forRootAsync({
      useFactory: clientOptions,
      inject: [ConfigService],
    }),
  ],
})
export class ClientModule implements NestModule {
  constructor(private readonly adapterHost: HttpAdapterHost) {}

  // Nest calls this after it adds the body parser and before the static module
  // adds its error handler, so the function above comes between the two
  configure(): void {
    this.adapterHost.httpAdapter.use(badJsonIsBadRequest);
  }
}
