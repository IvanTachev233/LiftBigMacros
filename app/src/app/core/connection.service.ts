import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, InjectionToken, inject, signal } from '@angular/core';
import { Network } from '@capacitor/network';

/**
 * Behind a token, because Capacitor's plugins are proxies that a spec can't spy
 * on. Not the proxy itself: it seems to have every method, so Angular would
 * call an ngOnDestroy on it.
 */
export const NETWORK = new InjectionToken<Pick<typeof Network, 'getStatus' | 'addListener'>>('Network', {
  factory: () => ({
    getStatus: () => Network.getStatus(),
    addListener: (event, listener) => Network.addListener(event, listener),
  }),
});

/** No answer from the API: no connection, or what is in front of it couldn't reach it */
export const isUnreachable = (error: unknown) =>
  error instanceof HttpErrorResponse && [0, 502, 503, 504].includes(error.status);

/**
 * Whether the phone or the browser says that it has no connection. Only for
 * telling the user: a request is sent all the same, as this can be wrong, and
 * with a connection the API can still be out of reach.
 */
@Injectable({ providedIn: 'root' })
export class ConnectionService {
  readonly offline = signal(false);

  constructor() {
    const network = inject(NETWORK);
    let changed = false;
    // Neither may fail the app: it then counts as connected
    network
      .addListener('networkStatusChange', ({ connected }) => {
        changed = true;
        this.offline.set(!connected);
      })
      .catch(() => undefined);
    network
      .getStatus()
      // A change is newer than this answer
      .then(({ connected }) => changed || this.offline.set(!connected))
      .catch(() => undefined);
  }
}
