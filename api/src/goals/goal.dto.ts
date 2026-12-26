import { IsEnum, ValidateBy, ValidateIf } from 'class-validator';
import { isCalendarDate, IsCalendarDate } from '../common/calendar-date';
import { IsBetween } from '../common/is-between';
import { IsDecimal } from '../common/is-decimal';
import { daysBetween, type CalendarDate } from '../expenditure/day';
import { KG_PLACES, MAX_KG, MIN_KG } from '../weigh-ins/weigh-in.dto';
import { GoalKind, MacroStyle } from './targets';

// The limits of what can be typed (draft — Ivan to confirm). They keep out
// mistakes and what a column can't hold; an aggressive goal is only warned
// about (Q19)
const MIN_SPEED = 0.01;
const MAX_SPEED = 5;
const SPEED_PLACES = 2;
const MAX_PROTEIN_G_PER_KG = 10;
const PROTEIN_PLACES = 1;

// Everywhere on earth it is UTC's date, the one before or the one after
const isTodaySomewhere = (date: CalendarDate) =>
  Math.abs(daysBetween(new Date().toISOString().slice(0, 10), date)) <= 1;

// Says nothing about what is not a date: that has its own message
function IsTodaySomewhere(): PropertyDecorator {
  return ValidateBy({
    name: 'isTodaySomewhere',
    validator: {
      validate: (date: unknown) =>
        !isCalendarDate(date) || isTodaySomewhere(date),
      defaultMessage: () => 'A goal starts today, not on $value',
    },
  });
}

/**
 * The `:date` of a goal that is saved: the user's today, as far as the API can
 * tell. An earlier one would change the targets that past days had
 * (draft — Ivan to confirm).
 */
export class StartDateParamDto {
  @IsCalendarDate()
  @IsTodaySomewhere()
  date!: CalendarDate;
}

const IfWeightChanges = () =>
  ValidateIf(
    ({ kind }: SaveGoalDto) => kind === GoalKind.GAIN || kind === GoalKind.LOSE,
  );
const IfCustom = () =>
  ValidateIf(({ macroStyle }: SaveGoalDto) => macroStyle === MacroStyle.CUSTOM);

/**
 * Saved as a whole. A figure that the goal has no use for, such as a speed when
 * maintaining, is not checked and not kept. The app shows these messages.
 */
export class SaveGoalDto {
  @IsEnum(GoalKind, { message: 'A goal is to gain, lose or maintain weight' })
  kind!: GoalKind;

  @IfWeightChanges()
  @IsDecimal(
    KG_PLACES,
    'A target weight is a number with at most one decimal place',
  )
  @IsBetween(
    MIN_KG,
    MAX_KG,
    `A target weight is between ${MIN_KG} and ${MAX_KG} kg`,
  )
  targetWeightKg?: number | null;

  @IfWeightChanges()
  @IsDecimal(
    SPEED_PLACES,
    'Speed is a number of kg a week with at most two decimal places',
  )
  @IsBetween(
    MIN_SPEED,
    MAX_SPEED,
    `Speed is between ${MIN_SPEED} and ${MAX_SPEED} kg a week`,
  )
  speedKgPerWeek?: number | null;

  @IsEnum(MacroStyle, {
    message: 'Macro style is high carb, high protein, high fat or custom',
  })
  macroStyle!: MacroStyle;

  @IfCustom()
  @IsDecimal(
    PROTEIN_PLACES,
    'Protein is a number of g per kg with at most one decimal place',
  )
  @IsBetween(
    0,
    MAX_PROTEIN_G_PER_KG,
    `Protein is between 0 and ${MAX_PROTEIN_G_PER_KG} g per kg`,
  )
  proteinGPerKg?: number | null;

  @IfCustom()
  @IsDecimal(0, 'Fat is a whole percentage of calories')
  @IsBetween(0, 100, 'Fat is between 0 and 100% of calories')
  fatPercent?: number | null;
}
