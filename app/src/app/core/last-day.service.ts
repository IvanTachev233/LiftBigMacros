import { Injectable, inject } from '@angular/core';
import type { LoggedDay } from './food-log.service';
import { PREFERENCES } from './native';

const KEY = 'last-day';

/**
 * The day the installed app loaded last, kept on the phone to show without a
 * connection (Q5). One day, of one user; it goes when the session ends. The web
 * build keeps none, as a browser can't open it without a connection either.
 * Storage that fails counts as empty.
 */
@Injectable({ providedIn: 'root' })
export class LastDayService {
  private storage = inject(PREFERENCES);
  private lastWrite: Promise<void> = Promise.resolve();

  /** Takes the place of the day kept before */
  keep(userId: string, day: LoggedDay) {
    this.inTurn(() => this.storage?.set({ key: KEY, value: JSON.stringify({ userId, day }) }));
  }

  /** The day kept for this user */
  async read(userId: string): Promise<LoggedDay | null> {
    await this.lastWrite;
    try {
      const { value } = (await this.storage?.get({ key: KEY })) ?? { value: null };
      const kept = value && (JSON.parse(value) as { userId: string; day: LoggedDay });
      return kept && kept.userId === userId ? kept.day : null;
    } catch {
      return null;
    }
  }

  clear() {
    this.inTurn(() => this.storage?.remove({ key: KEY }));
  }

  /** One write after another, so that the newest one stays */
  private inTurn(write: () => Promise<void> | undefined) {
    this.lastWrite = this.lastWrite.then(write).catch(() => undefined);
  }
}
