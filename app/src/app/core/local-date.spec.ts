import { localDay } from './local-date';

describe('localDay', () => {
  it("is the device's own day up to the last moment before midnight, and the next from midnight", () => {
    expect(localDay(new Date(2026, 0, 9, 23, 59, 59, 999))).toBe('2026-01-09');
    expect(localDay(new Date(2026, 0, 10, 0, 0))).toBe('2026-01-10');
  });

  it('is today without a date', () => {
    jasmine.clock().install().mockDate(new Date(2026, 11, 25, 0, 30));
    try {
      expect(localDay()).toBe('2026-12-25');
    } finally {
      jasmine.clock().uninstall();
    }
  });
});
