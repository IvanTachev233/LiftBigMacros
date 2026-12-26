import { BadRequestException, HttpStatus, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, LessThanOrEqual, MoreThan } from 'typeorm';
import { User } from '../auth/user.entity';
import { BodyData } from '../body-data/body-data.entity';
import {
  ExpenditureService,
  MissingForEstimate,
} from '../expenditure-series/expenditure.service';
import { addDays, type CalendarDate } from '../expenditure/day';
import type { Sex } from '../expenditure/starting-expenditure';
import { DailyTarget } from './daily-target.entity';
import type { SaveGoalDto } from './goal.dto';
import { Goal } from './goal.entity';
import {
  GoalKind,
  MacroStyle,
  targetsFor,
  warningsFor,
  type GoalWarning,
  type TargetBasis,
} from './targets';

/** A goal as the API answers it; its owner is the caller */
export type GoalView = Omit<Goal, 'id' | 'userId' | 'user' | 'acceptedLines'>;

export type TargetsView = Omit<DailyTarget, 'id' | 'userId' | 'user'>;

/** What holds on a day; `null` before the first */
export interface DayGoalView {
  goal: GoalView | null;
  targets: TargetsView | null;
}

/** A goal from the day it was set, with the figures it has now or had last */
export interface SetGoalView extends Omit<GoalView, 'startsOn'> {
  /** The day before the next was set; `null` for the one that holds */
  endsOn: string | null;
}

export interface NewGoalView {
  goal: GoalView;
  targets: TargetsView;
  /** The lines the goal crosses. They keep nobody from saving it (Q19) */
  warnings: GoalWarning[];
}

@Injectable()
export class GoalsService {
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly expenditure: ExpenditureService,
  ) {}

  /** Every goal the user has set, the newest first; an edited one comes once */
  async all(userId: string): Promise<SetGoalView[]> {
    const goals = await this.dataSource.manager.find(Goal, {
      where: { userId },
      order: { startsOn: 'DESC' },
    });
    // The newest row of each
    const set = goals.filter((goal, i) => goal.since !== goals[i - 1]?.since);
    return set.map((goal, i) => ({
      ...setGoalView(goal),
      endsOn: i === 0 ? null : addDays(set[i - 1].since, -1),
    }));
  }

  /** The goal and the targets of a day: the last to start by then */
  async on(userId: string, date: CalendarDate): Promise<DayGoalView> {
    const lastByThen = {
      where: { userId, startsOn: LessThanOrEqual(date) },
      order: { startsOn: 'DESC' },
    } as const;
    const { manager } = this.dataSource;
    const [goal, targets] = await Promise.all([
      manager.findOne(Goal, lastByThen),
      manager.findOne(DailyTarget, lastByThen),
    ]);
    return {
      goal: goal && goalView(goal),
      targets: targets && targetsView(targets),
    };
  }

  /** What saving this goal would answer; nothing is saved */
  async preview(
    userId: string,
    date: CalendarDate,
    dto: SaveGoalDto,
  ): Promise<NewGoalView> {
    const goal = toGoal(date, dto);
    goal.since = await sinceOf(this.dataSource.manager, userId, date, dto);
    const basis = await this.basisOn(userId, date);
    const targets = targetsFor(goal, basis);
    // Not a cap on the speed: there is no such target
    // (draft — Ivan to confirm)
    if (targets.kcal <= 0) {
      throw new BadRequestException(
        'This speed leaves no calories to eat; choose a lower one',
      );
    }
    return {
      goal,
      targets: { startsOn: date, ...targets },
      warnings: warningsFor(goal, targets.kcal, basis),
    };
  }

  /**
   * Saves the goal and its targets from this day on, in place of any that start
   * on it or later. A caller other than the controller must apply the limits of
   * SaveGoalDto and StartDateParamDto itself.
   */
  async save(
    userId: string,
    date: CalendarDate,
    dto: SaveGoalDto,
  ): Promise<NewGoalView> {
    const view = await this.preview(userId, date, dto);
    const later = { userId, startsOn: MoreThan(date) };
    // Saving it with the warnings in view accepts them (Q23)
    const acceptedLines = view.warnings.map(({ line }) => line);
    await this.dataSource.transaction(async (manager) => {
      await lockGoals(manager, userId);
      // Another goal may have been saved since
      view.goal.since = await sinceOf(manager, userId, date, dto);
      await manager.upsert(Goal, { userId, ...view.goal, acceptedLines }, [
        'userId',
        'startsOn',
      ]);
      await manager.upsert(DailyTarget, { userId, ...view.targets }, [
        'userId',
        'startsOn',
      ]);
      // One can start tomorrow, when the user has travelled west since
      await manager.delete(Goal, later);
      await manager.delete(DailyTarget, later);
    });
    return view;
  }

  /** The estimate and the trend on that day, on pause or not */
  private async basisOn(
    userId: string,
    date: CalendarDate,
  ): Promise<TargetBasis & { sex: Sex }> {
    const [{ missing, days }, body] = await Promise.all([
      this.expenditure.series(userId, { from: date, to: date }),
      this.dataSource.manager.findOneBy(BodyData, { userId }),
    ]);
    if (!body) throw missingFor(MissingForEstimate.BODY_DATA);
    const day = days.at(0);
    if (missing || !day || day.trendWeightKg === null) {
      throw missingFor(missing ?? MissingForEstimate.WEIGH_IN);
    }
    return {
      expenditureKcal: day.estimateKcal,
      trendWeightKg: day.trendWeightKg,
      sex: body.sex,
    };
  }
}

/**
 * Another change of this user's goals or targets waits here until this one is
 * saved, so the targets kept are always those of the goal kept
 */
export async function lockGoals(
  manager: EntityManager,
  userId: string,
): Promise<void> {
  await manager.findOne(User, {
    select: { id: true },
    where: { id: userId },
    lock: { mode: 'for_no_key_update' },
  });
}

/** The day a goal was set: today, or when it changes the one that holds, that one's */
async function sinceOf(
  manager: EntityManager,
  userId: string,
  date: CalendarDate,
  { kind, edited }: SaveGoalDto,
): Promise<CalendarDate> {
  if (!edited) return date;
  const held = await manager.findOne(Goal, {
    where: { userId, startsOn: LessThanOrEqual(date) },
    order: { startsOn: 'DESC' },
  });
  return held?.kind === kind ? held.since : date;
}

// (draft — Ivan to confirm)
const MISSING_MESSAGE: Record<MissingForEstimate, string> = {
  [MissingForEstimate.BODY_DATA]: 'Targets need your body data first',
  [MissingForEstimate.WEIGH_IN]: 'Targets need a weigh-in first',
};

const missingFor = (code: MissingForEstimate) =>
  new BadRequestException({
    statusCode: HttpStatus.BAD_REQUEST,
    code,
    message: MISSING_MESSAGE[code],
  });

// Null and not left out where there is no figure: an upsert keeps what the
// row had in a column it isn't given
function toGoal(startsOn: CalendarDate, dto: SaveGoalDto): GoalView {
  const maintains = dto.kind === GoalKind.MAINTAIN;
  const custom = dto.macroStyle === MacroStyle.CUSTOM;
  return {
    startsOn,
    since: startsOn,
    kind: dto.kind,
    targetWeightKg: dto.targetWeightKg ?? null,
    speedKgPerWeek: maintains ? null : (dto.speedKgPerWeek ?? null),
    macroStyle: dto.macroStyle,
    proteinGPerKg: custom ? (dto.proteinGPerKg ?? null) : null,
    fatPercent: custom ? (dto.fatPercent ?? null) : null,
  };
}

const goalView = (goal: Goal): GoalView => ({
  startsOn: goal.startsOn,
  ...setGoalView(goal),
});

const setGoalView = ({
  since,
  kind,
  targetWeightKg,
  speedKgPerWeek,
  macroStyle,
  proteinGPerKg,
  fatPercent,
}: Goal): Omit<GoalView, 'startsOn'> => ({
  since,
  kind,
  targetWeightKg,
  speedKgPerWeek,
  macroStyle,
  proteinGPerKg,
  fatPercent,
});

const targetsView = ({
  startsOn,
  kcal,
  proteinG,
  fatG,
  carbsG,
}: DailyTarget): TargetsView => ({ startsOn, kcal, proteinG, fatG, carbsG });
