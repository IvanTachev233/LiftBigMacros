import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BodyData } from './body-data.entity';

/** Body data as the API answers it; its owner is the caller */
export type BodyDataView = Pick<
  BodyData,
  'sex' | 'yearOfBirth' | 'heightCm' | 'activityLevel'
>;

@Injectable()
export class BodyDataService {
  constructor(
    @InjectRepository(BodyData)
    private readonly bodyData: Repository<BodyData>,
  ) {}

  /** A 404 until the user has saved it (draft — Ivan to confirm) */
  async get(userId: string): Promise<BodyDataView> {
    const saved = await this.bodyData.findOneBy({ userId });
    if (!saved) {
      throw new NotFoundException('There is no body data yet');
    }
    return toView(saved);
  }

  /**
   * Saves all of it, in place of what the user had. A caller other than the
   * controller must apply the limits of SaveBodyDataDto itself.
   */
  async save(userId: string, data: BodyDataView): Promise<BodyDataView> {
    const view = toView(data);
    // One statement, so that two requests at once can't both insert
    await this.bodyData.upsert({ userId, ...view }, ['userId']);
    return view;
  }
}

const toView = ({
  sex,
  yearOfBirth,
  heightCm,
  activityLevel,
}: BodyDataView): BodyDataView => ({
  sex,
  yearOfBirth,
  heightCm,
  activityLevel,
});
