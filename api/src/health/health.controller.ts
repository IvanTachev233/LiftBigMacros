import {
  Controller,
  Get,
  Header,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';

// For the Cloud Run startup probe and the pipeline smoke check; no auth and no
// data, only whether the database answers. The uptime check gets its own path
// in task Hf, without a query, so that it doesn't keep the database awake.
@Controller('health')
export class HealthController {
  private readonly logger = new Logger(HealthController.name);

  constructor(private readonly dataSource: DataSource) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  async health(): Promise<{ status: 'ok' }> {
    try {
      await this.dataSource.query('SELECT 1');
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Database check failed: ${reason}`);
      throw new ServiceUnavailableException();
    }
    return { status: 'ok' };
  }
}
