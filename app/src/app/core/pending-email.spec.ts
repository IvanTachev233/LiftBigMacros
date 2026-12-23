import { TestBed } from '@angular/core/testing';
import { clearStoredSession } from './auth.testing';
import { PendingEmail } from './pending-email';

describe('PendingEmail', () => {
  /** A new instance, as after a reload */
  const reload = () => {
    TestBed.resetTestingModule();
    return TestBed.inject(PendingEmail);
  };

  beforeEach(clearStoredSession);
  afterEach(clearStoredSession);

  it('keeps the address through a reload of the tab, until it is cleared', () => {
    expect(reload().get()).toBeNull();
    reload().set('jane@example.com');
    const pending = reload();
    expect(pending.get()).toBe('jane@example.com');
    pending.clear();
    expect(pending.get()).toBeNull();
    expect(reload().get()).toBeNull();
  });

  it('keeps the address for this run when storage is blocked', () => {
    const calls = (['getItem', 'setItem', 'removeItem'] as const).map((method) =>
      spyOn(Storage.prototype, method).and.throwError(new DOMException('blocked', 'SecurityError')),
    );
    const pending = reload();
    pending.set('jane@example.com');
    expect(pending.get()).toBe('jane@example.com');
    pending.clear();
    expect(pending.get()).toBeNull();
    calls.forEach((spy) => {
      expect(spy).toHaveBeenCalled();
      spy.and.callThrough();
    });
  });
});
