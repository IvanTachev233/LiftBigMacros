import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { DashboardGroup } from './dashboard-layout';
import { Dashboard } from './dashboard.entity';

export interface DashboardView {
  /** Null while the user has the default */
  groups: DashboardGroup[] | null;
}

@Injectable()
export class DashboardService {
  constructor(
    @InjectRepository(Dashboard)
    private readonly dashboards: Repository<Dashboard>,
  ) {}

  async get(userId: string): Promise<DashboardView> {
    const saved = await this.dashboards.findOneBy({ userId });
    return { groups: saved?.groups ?? null };
  }

  /** A caller other than the controller must check the layout itself */
  async save(userId: string, groups: DashboardGroup[]): Promise<DashboardView> {
    const own = groups.map(({ id, cards }) => ({ id, cards }));
    // One statement, so that two requests at once can't both insert
    await this.dashboards.upsert({ userId, groups: own }, ['userId']);
    return { groups: own };
  }

  /** Back to the default */
  async reset(userId: string): Promise<void> {
    await this.dashboards.delete({ userId });
  }
}
