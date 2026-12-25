import { HttpErrorResponse } from '@angular/common/http';

// (wording: draft — Ivan to confirm)
function requestError(err: HttpErrorResponse, noConnection: string): string {
  switch (err.status) {
    case 0:
      return `${noConnection} Check your internet and try again.`;
    case 404:
      return 'This no longer exists. It may have been deleted on another device.';
    default:
      return 'Something went wrong. Please try again.';
  }
}

/**
 * The message for something that couldn't be saved. It doesn't say that nothing
 * was: without a connection the answer may have been lost on the way back.
 */
export const saveError = (err: HttpErrorResponse) => requestError(err, 'Saving needs a connection.');

/** The message for something that couldn't be loaded */
export const loadError = (err: HttpErrorResponse) => requestError(err, "This couldn't be loaded.");
