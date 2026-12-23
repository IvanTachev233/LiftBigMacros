import { Injectable } from '@angular/core';
import { Observable, filter, fromEvent, map } from 'rxjs';

const ACCESS_KEY = 'access_token';
const REFRESH_KEY = 'refresh_token';

/**
 * Access and refresh tokens, kept in `localStorage` as in LiftBig's web build,
 * behind the same promises, so a native build can put secure storage here.
 * Storage that is blocked reads as empty; writes and clears to it are skipped,
 * and the in-memory session still works for this run.
 *
 * The trade-off (draft — Ivan to confirm): the session survives closing the
 * browser, which an app opened every day needs, but on a shared browser it
 * stays until someone signs out, and any script that got to run on this origin
 * could read it. An HttpOnly cookie would keep it from scripts; that needs a
 * different API than LiftBig's.
 */
@Injectable({ providedIn: 'root' })
export class TokenStore {
  /**
   * Emits when another tab removed the session from storage. The browser tells
   * only the other tabs, with a null key when all storage was cleared. Quiet if
   * a new session is already there by then.
   */
  readonly removedInAnotherTab$: Observable<void> = fromEvent<StorageEvent>(window, 'storage').pipe(
    filter(({ key }) => (key === REFRESH_KEY || key === null) && !read(REFRESH_KEY)),
    map(() => undefined),
  );

  async getAccessToken(): Promise<string | null> {
    return read(ACCESS_KEY);
  }

  async getRefreshToken(): Promise<string | null> {
    return read(REFRESH_KEY);
  }

  async setAccessToken(token: string): Promise<void> {
    write(ACCESS_KEY, token);
  }

  async setRefreshToken(token: string): Promise<void> {
    write(REFRESH_KEY, token);
  }

  /** Clears both tokens, best effort */
  async clear(): Promise<void> {
    remove(ACCESS_KEY);
    remove(REFRESH_KEY);
  }

  /**
   * What is stored at this moment: another tab of the app may have replaced
   * the pair. Not a promise, so nothing changes between reading and using it;
   * a native build has no second tab and needs no such read.
   */
  readNow(): { accessToken: string | null; refreshToken: string | null } {
    return { accessToken: read(ACCESS_KEY), refreshToken: read(REFRESH_KEY) };
  }
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Best effort
  }
}

function remove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Best effort; nothing could have been stored there either
  }
}
