import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { NUTRIENT_NAMES, type NutrientName } from '../foods/nutrients';
import {
  defaultTarget,
  NutrientTargetKind,
  type NutrientTargetValue,
} from './default-targets';
import type { SaveNutrientTargetDto } from './nutrient-target.dto';
import { NutrientTarget } from './nutrient-target.entity';

/** The target that holds for a nutrient, and the one it has without the user's own */
export interface NutrientTargetView extends NutrientTargetValue {
  nutrient: NutrientName;
  default: NutrientTargetValue;
}

@Injectable()
export class NutrientTargetsService {
  constructor(
    @InjectRepository(NutrientTarget)
    private readonly targets: Repository<NutrientTarget>,
  ) {}

  /** Of every nutrient, those without a target too */
  async all(userId: string): Promise<NutrientTargetView[]> {
    const own = await this.targets.findBy({ userId });
    return NUTRIENT_NAMES.map((name) =>
      toView(
        name,
        own.find(({ nutrient }) => nutrient === name),
      ),
    );
  }

  /** From now on, for past days too: only the latest is kept (draft — Ivan to confirm) */
  async save(
    userId: string,
    nutrient: NutrientName,
    { kind, amount }: SaveNutrientTargetDto,
  ): Promise<NutrientTargetView> {
    // The DTO let through an amount for a target
    const value = {
      kind,
      amount: kind === NutrientTargetKind.NONE ? null : amount!,
    };
    // One statement, so that two requests at once can't both insert
    await this.targets.upsert({ userId, nutrient, ...value }, [
      'userId',
      'nutrient',
    ]);
    return toView(nutrient, value);
  }

  /** Back to the default, of one or of all */
  async reset(userId: string, nutrient?: NutrientName): Promise<void> {
    await this.targets.delete({ userId, ...(nutrient && { nutrient }) });
  }
}

const toView = (
  nutrient: NutrientName,
  own?: NutrientTargetValue,
): NutrientTargetView => {
  const byDefault = defaultTarget(nutrient);
  const { kind, amount } = own ?? byDefault;
  return { nutrient, kind, amount, default: byDefault };
};
