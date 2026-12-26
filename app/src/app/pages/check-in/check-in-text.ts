import { formatDate } from '@angular/common';
import { CheckIn } from '../../core/check-ins.service';
import { GoalKind } from '../../core/goal-rules';
import { plainNumber } from '../plan/goal-text';
import { kcalText } from '../trends/estimate-text';

// (wording by Ivan's design of 2026-12-26; what it has no words for: draft — Ivan to confirm)

/** A week's change this close to the plan is within what trend weight moves by itself (draft — Ivan to confirm) */
const SMALL_KG = 0.2;
/** A change of expenditure that is worth naming (draft — Ivan to confirm) */
const SMALL_KCAL = 5;

const part = (date: string, format: string) => formatDate(`${date}T00:00`, format, 'en-US');

type Week = Pick<CheckIn, 'weekStartsOn' | 'weekEndsOn'>;

const weekStart = ({ weekStartsOn: from, weekEndsOn: to }: Week) =>
  part(from, from.slice(0, 7) === to.slice(0, 7) ? 'd' : 'd MMMM');

/** "21 to 27 December", or "28 December to 3 January" */
export const weekText = (week: Week) => `${weekStart(week)} to ${part(week.weekEndsOn, 'd MMMM')}`;

/** "21–27 December", short enough for a card */
export const weekShort = (week: Week) => `${weekStart(week)}–${part(week.weekEndsOn, 'd MMMM')}`;

export const weekday = (date: string) => part(date, 'EEEE');
export const month = (date: string) => part(date, 'MMMM');

/** "−0.25": a planned change with both its places */
export function plannedText(kg: number): string {
  const text = plainNumber(Math.abs(kg), 2);
  return text === '0' ? text : `${kg < 0 ? '−' : '+'}${text}`;
}

/** The change in trend weight against what the goal planned */
export function trendNote(changeKg: number | null, plannedKg: number): string {
  if (changeKg === null) return 'There is no trend weight from before this week to compare with.';
  const small = Math.abs(changeKg - plannedKg) <= SMALL_KG;
  if (Math.abs(plannedKg) < 0.005) {
    return `You planned to keep your weight.${small ? ' A small change like this is normal.' : ''}`;
  }
  const planned = `You planned ${plannedText(plannedKg)} kg.`;
  if (small) return `${planned} A small difference like this is normal.`;
  if (changeKg * plannedKg < 0) return `${planned} Your weight went the other way.`;
  return `${planned} This was ${Math.abs(changeKg) > Math.abs(plannedKg) ? 'faster' : 'slower'}.`;
}

/** The average intake against the average target, over the days that count */
export function intakeNote(averageKcal: number | null, targetKcal: number | null, days: number): string {
  if (averageKcal === null) return 'No day of this week can be counted.';
  const from = days < 7 ? `From ${days} ${days === 1 ? 'day' : 'days'}.` : '';
  if (targetKcal === null) return from;
  const over = Math.round(averageKcal) - Math.round(targetKcal);
  const against = over
    ? `${kcalText(Math.abs(over))} kcal ${over < 0 ? 'under' : 'over'} your target.`
    : 'Exactly on your target.';
  return `${against} ${from}`.trim();
}

/** What is burned now against a week ago */
export function burnNote(nowKcal: number, weekAgoKcal: number | null): string {
  if (weekAgoKcal === null) return '';
  const more = Math.round(nowKcal) - Math.round(weekAgoKcal);
  if (!more) return 'The same as a week ago.';
  return `You burn ${kcalText(Math.abs(more))} kcal ${more < 0 ? 'less' : 'more'} than a week ago, when it was ${kcalText(weekAgoKcal)}.`;
}

/** Why the targets change, and what they keep up */
export function suggestionNote(
  change: { kcal: number; macros: boolean },
  goal: { kind: GoalKind; speedKgPerWeek: number | null },
  burnedMoreKcal: number | null,
): string {
  if (!change.kcal) {
    return change.macros
      ? 'Your calories still fit your goal. Only your macros change a little.'
      : 'They stay as they are for the week to come.';
  }
  const reason =
    burnedMoreKcal !== null && Math.abs(burnedMoreKcal) >= SMALL_KCAL && burnedMoreKcal > 0 === change.kcal > 0
      ? `You burn a little ${burnedMoreKcal > 0 ? 'more' : 'less'} than last week. `
      : '';
  const keeps =
    goal.kind === 'MAINTAIN'
      ? 'keeps you at your weight'
      : `keeps you ${goal.kind === 'LOSE' ? 'losing' : 'gaining'} ${plainNumber(goal.speedKgPerWeek ?? 0, 2)} kg a week`;
  return `${reason}${kcalText(Math.abs(change.kcal))} kcal ${change.kcal > 0 ? 'more' : 'less'} a day ${keeps}.`;
}

/** The heading and the lines of a check-in that suggests nothing: each reason that holds */
export function noSuggestionText({ usableDays, noSuggestion }: CheckIn): { title: string; lines: string[] } {
  const reasons = noSuggestion.map(({ reason }) => reason);
  const few = reasons.includes('FEW_USABLE_DAYS');
  const lines: string[] = [];
  if (few) lines.push('A new suggestion needs at least 4 days.');
  if (reasons.includes('ON_PAUSE')) {
    lines.push(`${few ? 'Your estimate is also on pause. It' : 'It'} stays as it is until you log more food and weight.`);
  }
  if (reasons.includes('NO_CALORIES_LEFT')) lines.push('Choose a slower speed in Plan, and your targets follow at once.');
  lines.push('Your targets stay as they are until the next check-in.');
  const title = few
    ? usableDays === 0
      ? 'No day of this week can be counted'
      : `Only ${usableDays} ${usableDays === 1 ? 'day' : 'days'} of this week can be counted`
    : reasons.includes('ON_PAUSE')
      ? 'Your estimate is on pause'
      : 'Your goal leaves no calories to eat';
  return { title, lines };
}
