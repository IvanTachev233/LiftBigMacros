import { HttpErrorResponse } from '@angular/common/http';
import { loadError, saveError } from './save-error';

describe('saveError and loadError', () => {
  const failed = (status: number) => new HttpErrorResponse({ status });

  // Not that nothing was saved: the answer may have been lost on the way back
  it('without a connection, say what needs one', () => {
    expect(saveError(failed(0))).toBe('Saving needs a connection. Check your internet and try again.');
    expect(loadError(failed(0))).toBe("This couldn't be loaded. Check your internet and try again.");
  });

  for (const messageFor of [saveError, loadError]) {
    it('say that what is gone no longer exists', () => {
      expect(messageFor(failed(404))).toBe('This no longer exists. It may have been deleted on another device.');
    });

    for (const status of [400, 409, 500, 503]) {
      it(`have one general message for the rest, such as a ${status}`, () => {
        expect(messageFor(failed(status))).toBe('Something went wrong. Please try again.');
      });
    }
  }
});
