import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, Repository } from 'typeorm';
import {
  FIRST_DATE,
  LAST_DATE,
  type DateRangeDto,
} from '../common/calendar-date';
import type { CalendarDate } from '../expenditure/day';
import { WeighIn } from './weigh-in.entity';
import { weightSeries, type WeightSeriesRow } from './weight-series';

/** A weigh-in as the API answers it; its date names it */
export type WeighInView = Pick<WeighIn, 'date' | 'weightKg'>;

@Injectable()
export class WeighInsService {
  constructor(
    @InjectRepository(WeighIn)
    private readonly weighIns: Repository<WeighIn>,
  ) {}

  /**
   * Saves the day's weigh-in as typed by the user, in place of the one it had,
   * also an imported one. A caller other than the controller must apply the
   * limits of SaveWeighInDto itself.
   */
  async save(
    userId: string,
    date: CalendarDate,
    weightKg: number,
  ): Promise<WeighInView> {
    // One statement, so that two requests at once can't both insert
    await this.weighIns.upsert({ userId, date, weightKg, imported: false }, [
      'userId',
      'date',
    ]);
    return { date, weightKg };
  }

  list(
    userId: string,
    { from = FIRST_DATE, to = LAST_DATE }: DateRangeDto,
  ): Promise<WeighInView[]> {
    return this.weighIns.find({
      select: { date: true, weightKg: true },
      where: { userId, date: Between(from, to) },
      order: { date: 'ASC' },
    });
  }

  async delete(userId: string, date: CalendarDate): Promise<void> {
    const { affected } = await this.weighIns.delete({ userId, date });
    if (!affected) {
      throw new NotFoundException(`There is no weigh-in on ${date}`);
    }
  }

  async series(
    userId: string,
    range: DateRangeDto,
  ): Promise<WeightSeriesRow[]> {
    // From the first weigh-in, not from range.from: the trend needs them all
    const weighIns = await this.list(userId, { to: range.to });
    return weightSeries(weighIns, range);
  }
}
