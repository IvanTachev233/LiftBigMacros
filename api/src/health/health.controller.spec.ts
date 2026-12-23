import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  const query = jest.fn();
  const controller = new HealthController({ query } as unknown as DataSource);

  afterEach(() => {
    jest.restoreAllMocks();
    query.mockReset();
  });

  it('is ok when the database answers a trivial query', async () => {
    query.mockResolvedValueOnce([{ '?column?': 1 }]);

    await expect(controller.health()).resolves.toEqual({ status: 'ok' });
    expect(query).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith('SELECT 1');
  });

  it('is a 503 without the reason, which goes to the log, when it does not', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockReturnValue();
    query.mockRejectedValueOnce(new Error('connection terminated'));

    const error: unknown = await controller.health().catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect(
      JSON.stringify((error as ServiceUnavailableException).getResponse()),
    ).not.toContain('connection terminated');
    expect(warn).toHaveBeenCalledWith(
      'Database check failed: connection terminated',
    );
  });
});
