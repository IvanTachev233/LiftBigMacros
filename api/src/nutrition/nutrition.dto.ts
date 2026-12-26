import { IsIn } from 'class-validator';
import { IsCalendarDate } from '../common/calendar-date';
import type { CalendarDate } from '../expenditure/day';
import { VALUE_NAMES, type ValueName } from './nutrition-sums';

/** The `:value` of a route: the calories, a macro or a nutrient */
export class ValueParamDto {
  @IsIn(VALUE_NAMES, { message: 'There is no such value' })
  value!: ValueName;
}

/** `?from=&to=`, both of them needed and included */
export class PeriodDto {
  @IsCalendarDate()
  from!: CalendarDate;

  @IsCalendarDate()
  to!: CalendarDate;
}
