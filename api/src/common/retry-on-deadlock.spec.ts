import { retryOnDeadlock } from './retry-on-deadlock';

describe('retryOnDeadlock', () => {
  const deadlock = Object.assign(new Error('deadlock'), { code: '40P01' });

  it('answers with what the work does', async () => {
    const work = jest.fn().mockResolvedValue('done');
    expect(await retryOnDeadlock(work)).toBe('done');
    expect(work).toHaveBeenCalledTimes(1);
  });

  it('tries again after a deadlock', async () => {
    const work = jest
      .fn()
      .mockRejectedValueOnce(deadlock)
      .mockRejectedValueOnce(deadlock)
      .mockResolvedValue('done');
    expect(await retryOnDeadlock(work)).toBe('done');
    expect(work).toHaveBeenCalledTimes(3);
  });

  it('gives up after the last try', async () => {
    const work = jest.fn().mockRejectedValue(deadlock);
    await expect(retryOnDeadlock(work, 3)).rejects.toBe(deadlock);
    expect(work).toHaveBeenCalledTimes(3);
  });

  it.each([
    Object.assign(new Error('duplicate'), { code: '23505' }),
    new Error('other'),
    null,
  ])('passes anything else on at once', async (error) => {
    const work = jest.fn().mockRejectedValue(error);
    await expect(retryOnDeadlock(work)).rejects.toBe(error);
    expect(work).toHaveBeenCalledTimes(1);
  });
});
