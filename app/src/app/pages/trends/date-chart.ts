import { ScaleOptionsByType, TooltipItem, TooltipOptions } from 'chart.js';
import { shortDate } from '../log/days';
import { dateTicks } from './chart-range';

// What the charts over a range of days have in common

const HALF_A_DAY = 43_200_000;

/** Midnight in UTC, so that every day is as long as the others */
export const at = (date: string) => Date.parse(date);
const dateAt = (time: number) => new Date(time).toISOString().slice(0, 10);

/** A canvas can't use the tokens themselves; these are their values in the theme that shows now */
export function chartColours() {
  const css = getComputedStyle(document.documentElement);
  const token = (name: string) => css.getPropertyValue(name).trim();
  return {
    text: token('--text'),
    label: token('--text-2'),
    muted: token('--mid'),
    // As a fill the accent itself is too light for a line on the light theme's page
    accent: token('--accent-text'),
    page: token('--bg'),
    grid: token('--line'),
    surface: token('--surface-2'),
    range: token('--expenditure-range'),
    protein: token('--macro-protein'),
    fat: token('--macro-fat'),
    carbs: token('--macro-carbs'),
    uiFont: token('--font-ui'),
  };
}
export type ChartColours = ReturnType<typeof chartColours>;

export function dateScale(from: string, to: string, { label, uiFont }: ChartColours) {
  // A single day needs some room around it
  const room = from === to ? HALF_A_DAY : 0;
  const ticks = dateTicks(from, to);
  const labels = new Map(ticks.map((tick) => [at(tick.date), tick.label]));
  return {
    type: 'linear' as const,
    min: at(from) - room,
    max: at(to) + room,
    grid: { display: false },
    border: { display: false },
    afterBuildTicks: (scale: { ticks: { value: number }[] }) => {
      scale.ticks = ticks.map(({ date }) => ({ value: at(date) }));
    },
    ticks: {
      color: label,
      font: { family: uiFont, size: 12 },
      maxRotation: 0,
      callback: (value: number | string) => labels.get(Number(value)) ?? '',
    },
  };
}

export function valueScale(
  suggestedMin: number,
  suggestedMax: number,
  { grid, label, uiFont }: ChartColours,
  ticks: Partial<Pick<ScaleOptionsByType<'linear'>['ticks'], 'precision' | 'callback'>>,
) {
  return {
    suggestedMin,
    suggestedMax,
    grid: { color: grid },
    border: { display: false },
    ticks: { color: label, font: { family: uiFont, size: 12 }, maxTicksLimit: 5, ...ticks },
  };
}

/** The touched day as the title, over a label for each of its values */
export function dayTooltip(
  { surface, text, uiFont }: ChartColours,
  label: (item: TooltipItem<'line'>) => string | string[],
) {
  return {
    backgroundColor: surface,
    titleColor: text,
    bodyColor: text,
    titleFont: { family: uiFont },
    bodyFont: { family: uiFont },
    boxWidth: 8,
    boxHeight: 8,
    boxPadding: 5,
    callbacks: {
      title: (items: TooltipItem<'line'>[]) => (items.length ? shortDate(dateAt(items[0].parsed.x ?? 0)) : ''),
      label,
    } as TooltipOptions<'line'>['callbacks'],
  };
}
