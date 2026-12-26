import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { formatDate } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { Subscription } from 'rxjs';
import { GoalsService } from '../../core/goals.service';
import { localDay } from '../../core/local-date';
import { NutrientTargetsService } from '../../core/nutrient-targets.service';
import { FOOD_VALUES, FOOD_VALUE_GROUPS, FoodValue } from '../../core/nutrients';
import { Nutrition, NutritionService } from '../../core/nutrition.service';
import { loadError } from '../../core/save-error';
import { LoadStateComponent } from '../../shared/ui/load-state.component';
import { addDays, dayTitle, periodText } from '../log/days';
import { ChartRange, rangeStart } from '../trends/chart-range';
import { NutrientRow, NutrientRowsComponent } from './nutrient-rows.component';
import { amountOf, targetOf, targetText } from './value-target';

const PERIODS: { value: ChartRange | 'day'; label: string }[] = [
  { value: 'day', label: 'Day' },
  { value: '1W', label: '1 week' },
  { value: '1M', label: '1 month' },
  { value: '3M', label: '3 months' },
  { value: '1Y', label: '1 year' },
];

const foods = (count: number) => `${count} ${count === 1 ? 'food' : 'foods'}`;

/** Everything in the food of a day, or a day's average over a longer period, against the targets */
@Component({
  selector: 'app-nutrition',
  template: `
    <ion-header class="screen-header ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-back-button defaultHref="/dashboard" text="" aria-label="Back"></ion-back-button>
        </ion-buttons>
        <ion-title role="heading" aria-level="1">Nutrition</ion-title>
      </ion-toolbar>
    </ion-header>

    <ion-content class="screen-pushed">
      <ion-segment aria-label="Period" [value]="period()" (ionChange)="period.set($any($event).detail.value)">
        @for (option of periods; track option.value) {
          <ion-segment-button [value]="option.value"><ion-label>{{ option.label }}</ion-label></ion-segment-button>
        }
      </ion-segment>
      <p class="when">
        <span>{{ when() }}</span>&ngsp;
        <span>{{ count() }}</span>
      </p>
      <app-load-state [error]="error()" [loading]="loading()" what="your nutrition" (retry)="load()" />
      @if (nutrition(); as nutrition) {
        @if (nutrition.foods) {
          <app-nutrient-rows [groups]="groups()" [missing]="missing()" [linkParams]="{ date }" />
        } @else {
          <!-- (wording: draft — Ivan to confirm) -->
          <p class="empty-note text-secondary">
            {{ period() === 'day' ? 'Nothing logged on this day.' : 'No day in this period counts for an average yet.' }}
          </p>
        }
      }
    </ion-content>
  `,
  styles: `
    // Five names on a narrow phone
    ion-segment-button {
      --padding-start: 0;
      --padding-end: 0;
      min-width: 0;
      font-size: var(--fs-caption);
    }

    .when {
      display: flex;
      justify-content: space-between;
      margin: 12px 0 4px;
      font-size: var(--fs-note);

      span {
        color: var(--text-2);
      }
    }
  `,
  standalone: true,
  imports: [IonicModule, LoadStateComponent, NutrientRowsComponent],
})
export class NutritionPage {
  private service = inject(NutritionService);
  private goals = inject(GoalsService);
  private targets = inject(NutrientTargetsService);
  private asked?: Subscription;

  /** The day it is about; an average is over the days up to it */
  protected readonly date = inject(ActivatedRoute).snapshot.queryParamMap.get('date') ?? localDay();
  protected readonly periods = PERIODS;
  protected readonly period = signal<ChartRange | 'day'>('day');

  protected readonly nutrition = signal<Nutrition | null>(null);
  private failed = signal('');
  protected readonly error = computed(() => this.failed() || this.targets.error());
  protected readonly loading = computed(() => !this.nutrition());

  /** Today is never counted in an average until it is over */
  private days = computed(() => {
    const period = this.period();
    if (period === 'day') return { from: this.date, to: this.date };
    const to = this.date >= localDay() ? addDays(localDay(), -1) : this.date;
    return { from: rangeStart(period, to)!, to };
  });

  protected readonly when = computed(() => {
    if (this.period() !== 'day') return `Daily average, ${periodText(this.days().from, this.days().to)}`;
    const title = dayTitle(this.date, localDay());
    // "Fri 25 Dec" has the date in it
    return /\d/.test(title) ? title : `${title}, ${formatDate(`${this.date}T00:00`, 'd MMMM', 'en-US')}`;
  });
  protected readonly count = computed(() => (this.nutrition() ? foods(this.nutrition()!.foods) : ''));

  protected readonly missing = computed(() =>
    FOOD_VALUES.filter(({ name }) => !this.nutrition()?.values[name]).map(({ label }) => label),
  );
  protected readonly groups = computed(() =>
    FOOD_VALUE_GROUPS.map((group) => ({
      name: group,
      rows: FOOD_VALUES.filter((value) => value.group === group && this.nutrition()?.values[value.name]).map((value) =>
        this.row(value),
      ),
    })).filter(({ rows }) => rows.length),
  );

  constructor() {
    effect(() => {
      this.period();
      untracked(() => this.load());
    });
  }

  protected load() {
    const { from, to } = this.days();
    this.failed.set('');
    this.nutrition.set(null);
    // Only the period that shows
    this.asked?.unsubscribe();
    this.asked = this.service.period(from, to).subscribe({
      next: (nutrition) => this.nutrition.set(nutrition),
      error: (err: HttpErrorResponse) => this.failed.set(loadError(err)),
    });
    if (!this.targets.all()) this.targets.refresh();
    // The values are shown without them when they can't be loaded
    if (!this.goals.on(this.date)) this.goals.load(this.date).subscribe({ error: () => undefined });
  }

  private row(value: FoodValue): NutrientRow {
    const { amount, known, of } = this.nutrition()!.values[value.name]!;
    const target = targetOf(value, this.goals.on(this.date), this.targets.of(value.name));
    return {
      id: value.name,
      label: value.label,
      value: amountOf(value, amount),
      unit: value.unit,
      of: target && {
        amount,
        target: target.amount,
        shown: targetText(target.amount),
        percent: `${Math.round((amount / target.amount) * 100)}%`,
        max: target.max,
      },
      colour: value.colour,
      atLeast: known < of,
      note: known < of ? `from ${known} of ${foods(of)}` : undefined,
      link: `/nutrition/${value.name}`,
    };
  }
}
