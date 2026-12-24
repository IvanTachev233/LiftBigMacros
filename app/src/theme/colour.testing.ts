/** Colour maths for the theme's specs. Colours go in as #rrggbb, the way the tokens are written */

type Triple = [number, number, number];

/** Kinds of colour blindness: the first two are red-green, the last blue-yellow */
export const COLOUR_BLINDNESS = ['protanopia', 'deuteranopia', 'tritanopia'] as const;
export type ColourBlindness = (typeof COLOUR_BLINDNESS)[number];

/**
 * What each kind sees, for linear-light sRGB: Machado, Oliveira and Fernandes
 * (2009), severity 1.0. Each row gives one of the seen r, g and b.
 */
const SEEN: Record<ColourBlindness, [Triple, Triple, Triple]> = {
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritanopia: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
};

const dot = (a: Triple, b: Triple) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * Red, green and blue as amounts of light, 0 to 1. Anything but #rrggbb throws,
 * so a missing token can't pass a check as "not a number".
 */
export function linearRgb(hex: string): Triple {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(`Not a #rrggbb colour: "${hex}"`);
  // WCAG 2 has 0.03928 for sRGB's 0.04045; no 8-bit value lies between the two
  return [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as Triple;
}

/** Relative luminance (WCAG 2) */
function luminance(hex: string): number {
  return dot([0.2126, 0.7152, 0.0722], linearRgb(hex));
}

/** Contrast ratio (WCAG 2), from 1 to 21 */
export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** A linear-light colour as someone with this colour blindness sees it */
export function simulate(rgb: Triple, kind: ColourBlindness): Triple {
  // Some results fall just outside what a screen can show
  return SEEN[kind].map((row) => Math.min(1, Math.max(0, dot(row, rgb)))) as Triple;
}

/** Linear-light sRGB to OKLab (Björn Ottosson, 2020): lightness, green to red, blue to yellow */
export function oklab(rgb: Triple): Triple {
  const lms: Triple = [
    Math.cbrt(dot([0.4122214708, 0.5363325363, 0.0514459929], rgb)),
    Math.cbrt(dot([0.2119034982, 0.6806995451, 0.1073969566], rgb)),
    Math.cbrt(dot([0.0883024619, 0.2817188376, 0.6299787005], rgb)),
  ];
  return [
    dot([0.2104542553, 0.793617785, -0.0040720468], lms),
    dot([1.9779984951, -2.428592205, 0.4505937099], lms),
    dot([0.0259040371, 0.7827717662, -0.808675766], lms),
  ];
}

/**
 * How different two colours look: the straight-line distance in OKLab, times 100
 * (black to white is 100). With a kind, as someone with that colour blindness sees them.
 */
export function difference(a: string, b: string, kind?: ColourBlindness): number {
  const [x, y] = [a, b].map(linearRgb).map((rgb) => oklab(kind ? simulate(rgb, kind) : rgb));
  return 100 * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}
