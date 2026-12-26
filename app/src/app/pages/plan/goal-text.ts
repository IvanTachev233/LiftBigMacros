import { formatNumber } from '@angular/common';
import { GoalKind, MacroStyle } from '../../core/goal-rules';

export const GOAL_NAMES: Record<GoalKind, string> = {
  LOSE: 'Lose weight',
  MAINTAIN: 'Maintain weight',
  GAIN: 'Gain weight',
};

export const STYLE_NAMES: Record<MacroStyle, string> = {
  HIGH_CARB: 'High carb',
  HIGH_PROTEIN: 'High protein',
  HIGH_FAT: 'High fat',
  CUSTOM: 'Custom',
};

/** "0.25" or "1": no zeros at the end */
export const plainNumber = (value: number, places: number) => formatNumber(value, 'en-US', `1.0-${places}`);
