import { isEnum, IsEnum, IsInt } from 'class-validator';
import { IsCalendarDate, IsTodaySomewhere } from '../common/calendar-date';
import { IsListOf } from '../common/is-list-of';
import type { CalendarDate } from '../expenditure/day';
import { GoalKind, WarningLine } from '../goals/targets';

/** The `:date` of a check-in: the user's today, as far as the API can tell */
export class CheckInDateParamDto {
  @IsCalendarDate()
  @IsTodaySomewhere('A check-in is done today, not on $value')
  date!: CalendarDate;
}

/**
 * Names the week the user saw, so that a card left open from Sunday to Monday
 * doesn't answer the check-in of the next week
 */
export class AnswerCheckInDto {
  @IsCalendarDate()
  weekStartsOn!: CalendarDate;
}

/** The suggestion as the user saw it: nothing else is saved in its place */
export class AcceptCheckInDto extends AnswerCheckInDto {
  @IsEnum(GoalKind, { message: 'A goal is to gain, lose or maintain weight' })
  kind!: GoalKind;

  @IsInt({ message: 'Calories are a whole number' })
  kcal!: number;

  // The lines it warned about, none as an empty list: accepting it accepts them
  @IsListOf(
    (line) => isEnum(line, WarningLine),
    0,
    Object.keys(WarningLine).length,
    'warning lines',
  )
  warningLines!: WarningLine[];
}
