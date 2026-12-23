import { Injectable } from '@angular/core';

const KEY = 'pending-email';

/**
 * The address waiting for its code, from Register or Login to Check your email.
 * Kept in sessionStorage, so it survives a reload of this tab, and not in the
 * URL, which the server would log. With storage blocked it lasts until a reload.
 */
@Injectable({ providedIn: 'root' })
export class PendingEmail {
  private email = read();

  get(): string | null {
    return this.email;
  }

  set(email: string): void {
    this.email = email;
    try {
      sessionStorage.setItem(KEY, email);
    } catch {
      // Kept in memory only
    }
  }

  clear(): void {
    this.email = null;
    try {
      sessionStorage.removeItem(KEY);
    } catch {
      // Nothing could have been stored there either
    }
  }
}

function read(): string | null {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}
