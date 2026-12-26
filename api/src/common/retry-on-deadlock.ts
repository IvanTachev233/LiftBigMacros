// Postgres' code for a transaction it ended because two waited for each other
const DEADLOCK = '40P01';

const isDeadlock = (error: unknown) =>
  (error as { code?: unknown } | null)?.code === DEADLOCK;

/**
 * Runs `work` again when the database ended it over a deadlock, up to `tries`
 * times in all. It has to be a transaction of its own, so that nothing of the
 * failed try is left.
 */
export async function retryOnDeadlock<T>(
  work: () => Promise<T>,
  tries = 5,
): Promise<T> {
  for (let left = tries - 1; ; left--) {
    try {
      return await work();
    } catch (error) {
      if (left <= 0 || !isDeadlock(error)) throw error;
    }
  }
}
