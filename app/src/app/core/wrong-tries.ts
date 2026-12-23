import { HttpErrorResponse } from '@angular/common/http';
import { waitLabel } from './email-code';

/** As waitLabel, but in hours from an hour up: "1 h", "5 h 10 min" */
export function longWaitLabel(seconds: number): string {
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return waitLabel(seconds);
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)} h${rest ? ` ${rest} min` : ''}`;
}

/**
 * The message for a 429 after too many wrong passwords or wrong codes, or null
 * for any other answer. Only the start of the API's message tells it from the
 * 429 for codes asked for too often. (wording: draft — Ivan to confirm)
 */
export function wrongTriesError(err: HttpErrorResponse): string | null {
  const body = err.error as { message?: unknown; retryAfterSeconds?: unknown } | null;
  if (err.status !== 429 || typeof body?.message !== 'string') return null;
  const what = /^Too many wrong (passwords|codes)/.exec(body.message)?.[0];
  if (!what) return null;
  const seconds = body.retryAfterSeconds;
  // This wait can be hours, so without a time none is guessed
  const when = typeof seconds === 'number' && seconds > 0 ? `in ${longWaitLabel(seconds)}` : 'later';
  return `${what}. Try again ${when}.`;
}
