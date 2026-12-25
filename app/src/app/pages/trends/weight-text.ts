import { formatNumber } from '@angular/common';

/** "73.0": a weight always with its one decimal place */
export const weightText = (kg: number) => formatNumber(kg, 'en-US', '1.1-1');

/** "+1.3", "−0.4" or "0.0" */
export function changeText(kg: number): string {
  const text = weightText(Math.abs(kg));
  if (text === '0.0') return text;
  return `${kg < 0 ? '−' : '+'}${text}`;
}
