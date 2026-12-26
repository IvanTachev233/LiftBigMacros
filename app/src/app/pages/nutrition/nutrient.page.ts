import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { Subscription, forkJoin } from 'rxjs';
import { LoggedDay } from '../../core/food-log.service';
import { GoalsService } from '../../core/goals.service';
import { localDay } from '../../core/local-date';
import { NutrientTargetsService } from '../../core/nutrient-targets.service';
import { foodValue, isNutrient } from '../../core/nutrients';
import { NutritionService, ValueDay, ValueSum } from '../../core/nutrition.service';
import { loadError } from '../../core/save-error';
import { BottomSheetService } from '../../shared/ui/bottom-sheet.service';
import { LoadStateComponent } from '../../shared/ui/load-state.component';
import { dayInSentence, dayTitle, periodText } from '../log/days';
import { BarChartComponent, BarLine, BarSeries } from '../trends/bar-chart.component';
import { averagedDays, barValues, barsOf, isUsable } from '../trends/bars';
import { ChartFigure, ChartFiguresComponent } from '../trends/chart-figures.component';
import { ChartRange, rangeStart } from '../trends/chart-range';
import { RangeSegmentComponent } from '../trends/range-segment.component';
import { listOf, sourcesOf } from './sources';
import { TargetSheetComponent } from './target-sheet.component';
import { KIND_NAMES, amountOf, targetOf, targetText } from './value-target';

/** One value of the food: a day's amount, its average, a bar for each day, its target and which foods it came from */
@Component({
  selector: 'app-nutrient',
  templateUrl: './nutrient.page.html',
  styleUrls: ['./nutrient.page.scss'],
  standalone: true,
  imports: [
    IonicModule,
    RouterLink,
    LoadStateComponent,
    ChartFiguresComponent,
    BarChartComponent,
    RangeSegmentComponent,
  ],
})
export class NutrientPage {
  private service = inject(NutritionService);
  private goals = inject(GoalsService);
  private targets = inject(NutrientTargetsService);
  private bottomSheet = inject(BottomSheetService);
  private route = inject(ActivatedRoute).snapshot;
  private asked: Subscription[] = [];

  protected readonly value = foodValue(this.route.paramMap.get('value') ?? '');
  private date = this.route.queryParamMap.get('date') ?? localDay();
  /** The calories and macros have the goal's target */
  protected readonly fromGoal = !!this.value && !isNutrient(this.value.name);

  protected readonly listOf = listOf;
  protected readonly text = (amount: number) => amountOf(this.value!, amount);
  protected readonly onDay = () => {
    const day = dayInSentence(this.date, localDay());
    return /\d/.test(day) ? `on ${day}` : day;
  };

  protected readonly range = signal<ChartRange>('1W');
  private failed = signal('');
  private loaded = signal<{ days: ValueDay[]; day: LoggedDay; sum: ValueSum | null } | null>(null);
  /** Undefined until it is loaded; null when no day counts */
  private average = signal<ValueSum | null | undefined>(undefined);

  protected readonly error = computed(() => this.failed() || this.targets.error() || this.service.error());
  protected readonly loading = computed(() => !this.loaded() || !this.service.intake());

  protected readonly own = computed(() => this.value && this.targets.of(this.value.name));
  private wanted = computed(() => this.value && targetOf(this.value, this.goals.on(this.date), this.own()));
  protected readonly target = computed(() => {
    const target = this.wanted();
    const amount = target ? targetText(target.amount) : '';
    // (wording: draft — Ivan to confirm)
    if (this.fromGoal) return { amount, kind: target ? 'Set by your goal' : 'No target yet. Set a goal to get one.' };
    return { amount, kind: KIND_NAMES[target ? (target.max ? 'MAX' : 'MIN') : 'NONE'] };
  });

  private first = computed(() => this.loaded()?.days[0]?.date ?? this.date);
  private averaged = computed(() => averagedDays(this.range(), this.first(), localDay()));

  protected readonly chart = computed(() => {
    const loaded = this.loaded();
    const intake = this.service.intake();
    if (!this.value || !loaded || !intake) return null;
    const { title, unit, colour } = this.value;
    const today = localDay();
    const usable = new Set(intake.filter((day) => isUsable(day, today)).map(({ date }) => date));
    const bars = barsOf(rangeStart(this.range(), today) ?? this.first(), today);
    const target = this.wanted();
    const figure = (name: string, sum: ValueSum | null | undefined): ChartFigure => ({
      name,
      before: sum && sum.known < sum.of ? 'at least' : '',
      value: sum ? this.text(sum.amount) : '–',
      unit,
    });
    const day = figure(dayTitle(this.date, today), loaded.sum);
    const average = figure('Average', this.average());
    const averaged = this.averaged();
    const inWords = ({ before, value }: ChartFigure) => `${before ? `${before} ` : ''}${value} ${unit}`;
    return {
      bars,
      series: [
        {
          name: title,
          // The target's line is in the text colour
          colour: colour === 'other' || colour === 'kcal' ? 'muted' : colour,
          // A day where no food has a value is not a day with 0
          values: barValues(
            bars,
            loaded.days,
            ({ amount, known }) => (known ? amount : null),
            ({ date }) => usable.has(date),
          ),
        },
      ] as BarSeries[],
      line: target
        ? ({
            name: target.max ? 'Stay below' : 'Target',
            kind: 'target',
            values: bars.bars.map(() => target.amount),
          } as BarLine)
        : null,
      figures: [day, average],
      dates: averaged ? `Average of ${periodText(averaged.from, averaged.to)}` : '',
      label:
        `${title} by ${bars.unit}, ${periodText(bars.bars[0].from, today)}. ` +
        `${day.name} ${inWords(day)}, average ${inWords(average)}.`,
    };
  });

  protected readonly sources = computed(() => {
    const loaded = this.loaded();
    return this.value && loaded && sourcesOf(loaded.day.entries, this.value);
  });

  constructor() {
    this.load();
    effect(() => {
      const averaged = this.averaged();
      if (this.loaded()) untracked(() => this.loadAverage(averaged));
    });
  }

  protected load() {
    if (!this.value) return;
    const { name } = this.value;
    this.failed.set('');
    this.asked.forEach((request) => request.unsubscribe());
    this.asked = [
      forkJoin({
        days: this.service.valueByDay(name, localDay()),
        day: this.service.day(this.date),
        sums: this.service.period(this.date, this.date),
      }).subscribe({
        next: ({ days, day, sums }) => this.loaded.set({ days, day, sum: sums.values[name] ?? null }),
        error: (err: HttpErrorResponse) => this.failed.set(loadError(err)),
      }),
    ];
    this.service.refresh();
    this.targets.refresh();
    this.goals.load(this.date).subscribe({ error: () => undefined });
  }

  protected edit() {
    const target = this.own();
    if (!this.value || !target) return;
    const props = { value: this.value, target };
    void this.bottomSheet.open(TargetSheetComponent, { label: `${this.value.title} target`, props });
  }

  private loadAverage(days: { from: string; to: string } | null) {
    this.asked[1]?.unsubscribe();
    if (!days) {
      this.average.set(null);
      return;
    }
    this.asked[1] = this.service.period(days.from, days.to).subscribe({
      next: ({ values }) => this.average.set(values[this.value!.name] ?? null),
      error: (err: HttpErrorResponse) => this.failed.set(loadError(err)),
    });
  }
}
