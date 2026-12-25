import { Injectable, inject, signal } from '@angular/core';
import { NEVER, Observable, filter, fromEvent, map } from 'rxjs';
import { SECURE_STORAGE } from './native';

const ACCESS_KEY = 'access_token';
const REFRESH_KEY = 'refresh_token';

/**
 * Access and refresh tokens, kept in the phone's secure storage by the
 * installed app and in `localStorage` by the web build, as in LiftBig. Writes
 * and clears on the phone run one after another, in the order called. Storage
 * that fails or is blocked reads as empty, and Login says so on the phone
 * (Ivan, 2026-12-25); writes and clears to it are skipped,
 * and the in-memory session still works for this run.
 *
 * The trade-off on the web (draft — Ivan to confirm): the session survives closing the
 * browser, which an app opened every day needs, but on a shared browser it
 * stays until someone signs out, and any script that got to run on this origin
 * could read it. An HttpOnly cookie would keep it from scripts; that needs a
 * different API than LiftBig's.
 */
@Injectable({ providedIn: 'root' })
export class TokenStore {
  /** Null on the web */
  private secureStorage = inject(SECURE_STORAGE);
  private lastSecureWrite: Promise<void> = Promise.resolve();
  private readFailed = signal(false);

  /** True when secure storage could not be read, until a session is stored or cleared */
  readonly unreadable = this.readFailed.asReadonly();

  /**
   * Emits when another tab removed the session from storage. The browser tells
   * only the other tabs, with a null key when all storage was cleared. Quiet if
   * a new session is already there by then. The installed app has no other tab.
   */
  readonly removedInAnotherTab$: Observable<void> = this.secureStorage
    ? NEVER
    : fromEvent<StorageEvent>(window, 'storage').pipe(
        filter(({ key }) => (key === REFRESH_KEY || key === null) && !read(REFRESH_KEY)),
        map(() => undefined),
      );

  getAccessToken(): Promise<string | null> {
    return this.get(ACCESS_KEY);
  }

  getRefreshToken(): Promise<string | null> {
    return this.get(REFRESH_KEY);
  }

  setAccessToken(token: string): Promise<void> {
    return this.set(ACCESS_KEY, token);
  }

  setRefreshToken(token: string): Promise<void> {
    return this.set(REFRESH_KEY, token);
  }

  /** Clears both tokens, best effort */
  async clear(): Promise<void> {
    const secure = this.secureStorage;
    if (secure) {
      // Each on its own, so one that fails doesn't keep the other
      void this.inTurn(() => secure.removeItem(REFRESH_KEY));
      return this.inTurn(() => secure.removeItem(ACCESS_KEY));
    }
    remove(ACCESS_KEY);
    remove(REFRESH_KEY);
  }

  /**
   * What is stored at this moment: another tab of the app may have replaced
   * the pair. Not a promise, so nothing changes between reading and using it.
   * The installed app has no other tab, so there it finds nothing.
   */
  readNow(): { accessToken: string | null; refreshToken: string | null } {
    if (this.secureStorage) return { accessToken: null, refreshToken: null };
    return { accessToken: read(ACCESS_KEY), refreshToken: read(REFRESH_KEY) };
  }

  private async get(key: string): Promise<string | null> {
    if (!this.secureStorage) return read(key);
    try {
      return await this.secureStorage.getItem(key);
    } catch {
      this.readFailed.set(true);
      return null;
    }
  }

  private async set(key: string, token: string): Promise<void> {
    const secure = this.secureStorage;
    if (secure) return this.inTurn(() => secure.setItem(key, token));
    write(key, token);
  }

  /** Runs a write to secure storage after the ones before it; never rejects */
  private inTurn(run: () => Promise<void>): Promise<void> {
    this.readFailed.set(false);
    this.lastSecureWrite = this.lastSecureWrite.then(run).catch(() => undefined);
    return this.lastSecureWrite;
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
