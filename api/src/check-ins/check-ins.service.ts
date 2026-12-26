import { ConflictException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { isDeepStrictEqual } from 'node:util';
import {
  Between,
  DataSource,
  EntityManager,
  LessThanOrEqual,
  MoreThan,
} from 'typeorm';
import { BodyData } from '../body-data/body-data.entity';
import { ExpenditureService } from '../expenditure-series/expenditure.service';
import { addDays, type CalendarDate } from '../expenditure/day';
import { ImportedDay } from '../food-log/imported-day.entity';
import { LogDay } from '../food-log/log-day.entity';
import { DailyTarget } from '../goals/daily-target.entity';
import { Goal } from '../goals/goal.entity';
import {
  GoalsService,
  lockGoals,
  type DayGoalView,
} from '../goals/goals.service';
import type { AcceptCheckInDto, AnswerCheckInDto } from './check-in.dto';
import { CheckIn, CheckInAnswer } from './check-in.entity';
import {
  checkInOf,
  heldOn,
  maintaining,
  weekBefore,
  type CheckInView,
  type Suggestion,
} from './check-in';

export interface WaitingCheckInView {
  /** `null` once it is answered, and before a goal has held in the week */
  checkIn: CheckInView | null;
}

/** The goals and targets up to today, the earliest first */
interface Plans {
  goals: Goal[];
  targets: DailyTarget[];
}

@Injectable()
export class CheckInsService {
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly expenditure: ExpenditureService,
    private readonly goals: GoalsService,
  ) {}

  /**
   * The check-in of the week that ended last. An earlier one that was never
   * answered doesn't wait any longer (draft — Ivan to confirm).
   */
  async waiting(
    userId: string,
    today: CalendarDate,
  ): Promise<WaitingCheckInView> {
    const plans = await plansToCheck(this.dataSource.manager, userId, today);
    return { checkIn: plans && (await this.checkIn(userId, today, plans)) };
  }

  /** Saves the suggestion the user saw, from today on, or nothing at all */
  async accept(
    userId: string,
    today: CalendarDate,
    seen: AcceptCheckInDto,
  ): Promise<DayGoalView> {
    const plans = await plansToCheck(
      this.dataSource.manager,
      userId,
      today,
      seen,
    );
    if (!plans) throw nothingWaits();
    const { suggestion } = await this.checkIn(userId, today, plans);
    if (!suggestion || !isAsSeen(suggestion, seen)) throw suggestionChanged();

    await this.dataSource.transaction(async (manager) => {
      await lockGoals(manager, userId);
      // Another answer or another goal may have been saved since
      const now = await plansToCheck(manager, userId, today, seen);
      if (!now) throw nothingWaits();
      if (!isDeepStrictEqual(now, plans)) throw suggestionChanged();

      const goal = heldOn(plans.goals, today)!;
      const acceptedLines = [...goal.acceptedLines, ...seen.warningLines];
      if (suggestion.kind === goal.kind) {
        await manager.update(Goal, { id: goal.id }, { acceptedLines });
      } else {
        // At the target weight: a new goal, so that the past keeps the old one
        await manager.upsert(
          Goal,
          {
            ...maintaining(goal),
            id: undefined,
            startsOn: today,
            since: today,
            acceptedLines,
          },
          ['userId', 'startsOn'],
        );
      }
      await manager.upsert(
        DailyTarget,
        { userId, startsOn: today, ...suggestion.targets },
        ['userId', 'startsOn'],
      );
      await answer(manager, userId, seen, CheckInAnswer.ACCEPTED);
    });
    return this.goals.on(userId, today);
  }

  /** Keeps the goal and the targets as they are */
  async decline(
    userId: string,
    today: CalendarDate,
    seen: AnswerCheckInDto,
  ): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      await lockGoals(manager, userId);
      if (!(await plansToCheck(manager, userId, today, seen))) {
        throw nothingWaits();
      }
      await answer(manager, userId, seen, CheckInAnswer.DECLINED);
    });
  }

  private async checkIn(
    userId: string,
    today: CalendarDate,
    plans: Plans,
  ): Promise<CheckInView> {
    const { manager } = this.dataSource;
    const week = weekBefore(today);
    const marked = {
      where: {
        userId,
        date: Between(week.from, week.to),
        partlyLogged: true,
      },
    };
    const [{ days: estimates }, usableIntake, byUser, byImport, { sex }] =
      await Promise.all([
        // From the day before the week, whose trend weight the change is from
        this.expenditure.series(userId, {
          from: addDays(week.from, -1),
          to: today,
        }),
        this.expenditure.usableIntake(userId, week),
        manager.find(LogDay, marked),
        manager.find(ImportedDay, marked),
        // There is no goal without body data, and it can't be deleted
        manager.findOneByOrFail(BodyData, { userId }),
      ]);
    return checkInOf({
      today,
      ...plans,
      usableIntake,
      partlyLogged: new Set([...byUser, ...byImport].map(({ date }) => date)),
      estimates,
      sex,
    });
  }
}

/**
 * What the check-in of the last week is worked out from, or `null` when none
 * waits: the week is answered, no goal held in it (draft — Ivan to confirm), or
 * it isn't the one the user saw. None waits either while the newest goal starts
 * tomorrow, as when the user has travelled west since: it would soon take the
 * place of what was accepted.
 */
async function plansToCheck(
  manager: EntityManager,
  userId: string,
  today: CalendarDate,
  seen?: AnswerCheckInDto,
): Promise<Plans | null> {
  const week = weekBefore(today);
  if (seen && seen.weekStartsOn !== week.from) return null;
  if (await manager.existsBy(CheckIn, { userId, weekStartsOn: week.from })) {
    return null;
  }
  if (
    await manager.existsBy(DailyTarget, { userId, startsOn: MoreThan(today) })
  ) {
    return null;
  }
  const upToToday = {
    where: { userId, startsOn: LessThanOrEqual(today) },
    order: { startsOn: 'ASC' },
  } as const;
  const goals = await manager.find(Goal, upToToday);
  if (!heldOn(goals, week.to)) return null;
  return { goals, targets: await manager.find(DailyTarget, upToToday) };
}

const isAsSeen = (
  { kind, targets, warnings }: Suggestion,
  seen: AcceptCheckInDto,
) =>
  kind === seen.kind &&
  targets.kcal === seen.kcal &&
  warnings.length === seen.warningLines.length &&
  warnings.every(({ line }) => seen.warningLines.includes(line));

const answer = (
  manager: EntityManager,
  userId: string,
  { weekStartsOn }: AnswerCheckInDto,
  given: CheckInAnswer,
) => manager.insert(CheckIn, { userId, weekStartsOn, answer: given });

// Both messages: draft — Ivan to confirm. The app loads the check-in again
const nothingWaits = () =>
  new ConflictException('There is no check-in to answer for this week');
const suggestionChanged = () =>
  new ConflictException('The suggestion has changed; look at it again');
