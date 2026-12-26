// The small charts of the Dashboard's cards, as SVG paths in a box of 141 by 52
// (Ivan's design, 2026-12-26)

/** How a shape is painted; the card component has the colours */
export type ShapeLook =
  | 'band'
  | 'expenditure'
  | 'expenditure-dots'
  | 'expenditure-dotted'
  | 'trend'
  | 'scale'
  | 'dots'
  | 'bar'
  | 'track'
  | 'gap'
  | 'mark'
  | 'hatch'
  | 'value'
  | 'missed'
  | 'half'
  | 'done'
  | 'protein'
  | 'fat'
  | 'carbs'
  | 'other'
  | 'nothing';

export interface Shape {
  path: string;
  look: ShapeLook;
}

type Point = [number, number];

const WIDTH = 141;
/** Of a day's bar, and from one to the next: seven fit */
const BAR = 15;
const BAR_STEP = 21;
const FLOOR = 51;
const BAR_ROOM = 50;
/** Where a target is on a bar that ends at 125% of it */
const TARGET_AT = WIDTH * 0.8;

const n = (value: number) => String(Math.round(value * 10) / 10);

function roundedBar(x: number, y: number, width: number, height: number, radius: number): string {
  if (width <= 0 || height <= 0) return '';
  const r = Math.min(radius, width / 2, height / 2);
  const [across, down] = [n(width - 2 * r), n(height - 2 * r)];
  const corner = (dx: number, dy: number) => `a${n(r)} ${n(r)} 0 0 1 ${n(dx)} ${n(dy)}`;
  return (
    `M${n(x + r)} ${n(y)}h${across}${corner(r, r)}v${down}${corner(-r, r)}` +
    `h-${across}${corner(-r, -r)}v-${down}${corner(r, -r)}z`
  );
}

const lineOf = (points: readonly Point[]) => points.map(([x, y], i) => `${i ? 'L' : 'M'}${n(x)} ${n(y)}`).join('');

const dotsOf = (points: readonly Point[], r: number) =>
  points.map(([x, y]) => `M${n(x - r)} ${n(y)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`).join('');

/** From left to right; one alone stands in the middle, and values that are all the same at half the height */
function pointsOf(values: readonly number[], lowest: number, highest: number): Point[] {
  return values.map((value, i) => [
    values.length > 1 ? 3 + (i * 135) / (values.length - 1) : WIDTH / 2,
    highest > lowest ? 48 - ((value - lowest) / (highest - lowest)) * 44 : 26,
  ]);
}

export function expenditureShapes(days: readonly { estimateKcal: number; lowKcal: number; highKcal: number }[]): Shape[] {
  const lowest = Math.min(...days.map(({ lowKcal }) => lowKcal));
  const highest = Math.max(...days.map(({ highKcal }) => highKcal));
  const of = (values: number[]) => pointsOf(values, lowest, highest);
  const line = of(days.map(({ estimateKcal }) => estimateKcal));
  const band = [
    ...of(days.map(({ highKcal }) => highKcal)),
    ...of(days.map(({ lowKcal }) => lowKcal)).reverse(),
  ];
  return [
    { path: `${lineOf(band)}z`, look: 'band' },
    { path: lineOf(line), look: 'expenditure' },
    { path: dotsOf(line, 3.2), look: 'expenditure-dots' },
  ];
}

export function trendShapes(kg: readonly number[]): Shape[] {
  // A little room, and a day's grams aren't blown up into a slope
  const middle = (Math.min(...kg) + Math.max(...kg)) / 2;
  const half = Math.max(0.3, ((Math.max(...kg) - Math.min(...kg)) / 2) * 1.2);
  const points = pointsOf(kg, middle - half, middle + half);
  return points.length > 1 ? [{ path: lineOf(points), look: 'trend' }] : [{ path: dotsOf(points, 2.8), look: 'dots' }];
}

export function scaleShapes(kg: readonly number[]): Shape[] {
  const points = pointsOf(kg, Math.min(...kg), Math.max(...kg));
  return [
    { path: lineOf(points), look: 'scale' },
    { path: dotsOf(points, 2.8), look: 'dots' },
  ];
}

/** A bar for each day eaten on, under a dotted line of what was burned */
export function balanceShapes(eaten: readonly (number | null)[], burned: readonly (number | null)[]): Shape[] {
  const most = Math.max(1, ...eaten.map((kcal) => kcal ?? 0), ...burned.map((kcal) => kcal ?? 0));
  const height = (kcal: number) => (kcal / most) * BAR_ROOM;
  const bars = eaten.map((kcal, i) =>
    kcal ? roundedBar(i * BAR_STEP, FLOOR - height(kcal), BAR, height(kcal), 3) : '',
  );
  const line: Point[] = [];
  burned.forEach((kcal, i) => {
    if (kcal !== null) line.push([i * BAR_STEP + BAR / 2, FLOOR - height(kcal)]);
  });
  return [
    { path: bars.join(''), look: 'bar' },
    { path: lineOf(line), look: 'expenditure-dotted' },
  ];
}

/** The calories of each day's macros on top of each other, protein last; null for a day without */
export function macroShapes(days: readonly ({ protein: number; fat: number; carbs: number } | null)[]): Shape[] {
  const most = Math.max(1, ...days.map((day) => (day ? day.protein + day.fat + day.carbs : 0)));
  const paths = { carbs: '', fat: '', protein: '' };
  days.forEach((day, i) => {
    let top = FLOOR;
    for (const macro of ['carbs', 'fat', 'protein'] as const) {
      const height = ((day?.[macro] ?? 0) / most) * BAR_ROOM;
      top -= height;
      // A hair between two
      if (height > 1.2) paths[macro] += `M${i * BAR_STEP} ${n(top)}h${BAR}v${n(height - 1.2)}h-${BAR}z`;
    }
  });
  return (['carbs', 'fat', 'protein'] as const).map((macro) => ({ path: paths[macro], look: macro }));
}

/** How far along to the target weight, from 0 to 100 */
export const goalShapes = (percent: number): Shape[] => [
  { path: roundedBar(0, 18, WIDTH, 10, 5), look: 'track' },
  { path: roundedBar(0, 18, (WIDTH * percent) / 100, 10, 5), look: 'value' },
];

/** Where the weight is in the range to stay in, from 0 to 1 */
export function rangeShapes(place: number): Shape[] {
  const x = 5 + Math.max(0, Math.min(1, place)) * (WIDTH - 10);
  return [
    { path: roundedBar(0, 18, WIDTH, 10, 5), look: 'track' },
    { path: dotsOf([[x, 23]], 7), look: 'dots' },
  ];
}

/** Thirty days in three rows of ten */
export function habitShapes(marks: readonly ('done' | 'half' | null)[]): Shape[] {
  const paths = { missed: '', half: '', done: '' };
  marks.forEach((mark, i) => {
    const [x, y] = [(i % 10) * 14.4, 3 + Math.floor(i / 10) * 16];
    if (mark === 'done') paths.done += roundedBar(x, y, 11.4, 11.4, 3);
    else paths[mark ?? 'missed'] += roundedBar(x + 0.75, y + 0.75, 9.9, 9.9, 3);
    if (mark === 'half') paths.done += `M${n(x)} ${n(y + 11.4)}h11.4v-11.4z`;
  });
  return (['missed', 'half', 'done'] as const).map((look) => ({ path: paths[look], look }));
}

/** What was eaten against a target, which is at 80% of the bar; hatched after it for one to stay below */
export function targetShapes(amount: number, target: { amount: number; max: boolean } | null, look: ShapeLook): Shape[] {
  const track: Shape = { path: roundedBar(0, 24, WIDTH, 10, 5), look: 'track' };
  if (!target) return [track];
  const width = Math.min(WIDTH, (TARGET_AT * amount) / target.amount);
  return [
    track,
    { path: roundedBar(0, 24, width, 10, 5), look },
    ...(target.max ? [{ path: 'M114.8 32.5l6-7M122.8 32.5l6-7M130.8 32.5l5-6', look: 'hatch' as const }] : []),
    { path: `M${TARGET_AT} 21v16`, look: 'gap' },
    { path: `M${TARGET_AT} 20.5v17`, look: 'mark' },
  ];
}

export const nothingShapes = (): Shape[] => [{ path: 'M3 44H138', look: 'nothing' }];
