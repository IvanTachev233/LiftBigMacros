import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { checkmark } from 'ionicons/icons';
import { MAINTAIN_KCAL, MAINTAIN_KG } from '../../core/goal-rules';
import { GoalsService } from '../../core/goals.service';
import { localDay } from '../../core/local-date';
import { WeighInsService } from '../../core/weigh-ins.service';
import { planTab } from '../../shared/ui/icons';
import { LargeTitleComponent } from '../../shared/ui/large-title.component';
import { TabHeaderComponent } from '../../shared/ui/tab-header.component';
import { longDate, periodText, shortDate } from '../log/days';
import { changeText, weightText } from '../trends/weight-text';
import { GoalBarComponent } from './goal-bar.component';
import { Progress, endDate, lengthOf, progressOf } from './goal-progress';
import { GOAL_NAMES, plainNumber } from './goal-text';
import { PastGoal, PastGoalRowComponent } from './past-goal-row.component';

/** The goal that holds with its daily targets, and the goals before it */
@Component({
  selector: 'app-plan',
  templateUrl: './plan.page.html',
  styleUrls: ['./plan.page.scss'],
  standalone: true,
  imports: [IonicModule, RouterLink, TabHeaderComponent, LargeTitleComponent, GoalBarComponent, PastGoalRowComponent],
})
export class PlanPage {
  private goals = inject(GoalsService);
  private weighIns = inject(WeighInsService);

  protected readonly error = computed(() => this.goals.error() || this.weighIns.error());
  /** Until all are there, or the page would move as they come in */
  protected readonly loaded = computed(() => !!this.goals.all() && !!this.weighIns.trend());

  protected readonly current = computed(() => {
    const [goal] = this.goals.all() ?? [];
    const trend = this.weighIns.trend();
    if (!goal || !trend) return null;
    const today = localDay();
    const progress = progressOf(goal, trend, today);
    return {
      name: GOAL_NAMES[goal.kind],
      since: `Since ${longDate(goal.since)}`,
      now: progress && weightText(progress.endKg),
      moving: progress && goal.kind !== 'MAINTAIN' ? moving(progress, goal.speedKgPerWeek!, today) : null,
      staying: progress && goal.kind === 'MAINTAIN' ? staying(progress) : null,
      targets: this.targets(goal.kind === 'MAINTAIN', today),
    };
  });

  protected readonly past = computed((): PastGoal[] => {
    const trend = this.weighIns.trend() ?? [];
    return (this.goals.all() ?? []).slice(1).map((goal) => {
      const progress = progressOf(goal, trend, localDay());
      return {
        since: goal.since,
        name: GOAL_NAMES[goal.kind].split(' ')[0],
        period: periodText(goal.since, goal.endsOn!),
        weights: progress && `${weightText(progress.startKg)} → ${weightText(progress.endKg)}`,
        result: progress && resultOf(progress),
      };
    });
  });

  constructor() {
    addIcons({ checkmark, planTab });
  }

  ionViewWillEnter() {
    this.load();
  }

  protected load() {
    this.goals.refresh();
    this.weighIns.refresh();
  }

  private targets(asRange: boolean, today: string) {
    const targets = this.goals.on(today)?.targets;
    if (!targets) return null;
    const kcal = (value: number) => plainNumber(value, 0);
    return {
      kcal: asRange
        ? `${kcal(targets.kcal - MAINTAIN_KCAL)}–${kcal(targets.kcal + MAINTAIN_KCAL)}`
        : kcal(targets.kcal),
      asRange,
      macros: [
        { id: 'protein', name: 'Protein', grams: kcal(targets.proteinG) },
        { id: 'fat', name: 'Fat', grams: kcal(targets.fatG) },
        { id: 'carbs', name: 'Carbs', grams: kcal(targets.carbsG) },
      ],
    };
  }
}

function moving({ startKg, endKg, targetKg, leftKg, percentDone }: Progress, speed: number, today: string) {
  const end = endDate(today, leftKg, speed);
  const left = lengthOf(Math.round((leftKg / speed) * 7));
  return {
    percent: percentDone!,
    start: weightText(startKg),
    target: weightText(targetKg),
    speed: plainNumber(speed, 2),
    share: `${plainNumber((speed / endKg) * 100, 2)}% of body weight`,
    // (wording: draft — Ivan to confirm)
    end: leftKg ? shortDate(end) : 'Reached',
    left: leftKg ? `${left.count} ${left.unit} left` : 'You are at your target weight',
  };
}

/** The range takes the middle half of the bar */
function staying({ endKg, targetKg, range }: Progress) {
  const place = 50 + ((endKg - targetKg) / MAINTAIN_KG) * 25;
  return {
    lowest: weightText(targetKg - MAINTAIN_KG),
    highest: weightText(targetKg + MAINTAIN_KG),
    target: weightText(targetKg),
    away: changeText(endKg - targetKg),
    place: Math.min(97, Math.max(3, place)),
    inRange: range === 'in',
    // (wording: draft — Ivan to confirm)
    state: { below: 'Below range', in: 'In range', above: 'Above range' }[range!],
  };
}

/** How a past goal ended. (wording: draft — Ivan to confirm, but for "On target" and "88% done") */
export const resultOf = ({ percentDone, range }: Progress): string =>
  percentDone !== null
    ? percentDone === 100
      ? 'Reached'
      : `${percentDone}% done`
    : { below: 'Below range', in: 'On target', above: 'Above range' }[range!];
