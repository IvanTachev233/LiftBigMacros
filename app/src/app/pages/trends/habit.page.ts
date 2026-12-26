import { Component, computed, inject, signal } from '@angular/core';
import { formatDate } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronBack, chevronForward } from 'ionicons/icons';
import { localDay } from '../../core/local-date';
import { NutritionService } from '../../core/nutrition.service';
import { WeighInsService } from '../../core/weigh-ins.service';
import { LoadStateComponent } from '../../shared/ui/load-state.component';
import { addDays, longDate, mondayOf, periodText } from '../log/days';
import { ChartFiguresComponent } from './chart-figures.component';
import { DetailRow, DetailRowsComponent } from './detail-rows.component';
import { MonthDay, currentStreak, daysThisWeek, foodMarks, longestStreak, monthOf, weighInMarks } from './habits';

const dayCount = (count: number) => ({ value: String(count), unit: count === 1 ? 'day' : 'days' });

/** The days with a weigh-in, or with food: this week, the streaks and a month at a time */
@Component({
  selector: 'app-habit',
  templateUrl: './habit.page.html',
  styleUrls: ['./habit.page.scss'],
  standalone: true,
  imports: [IonicModule, LoadStateComponent, ChartFiguresComponent, DetailRowsComponent],
})
export class HabitPage {
  private weighIns = inject(WeighInsService);
  private nutrition = inject(NutritionService);

  /** Food logging, or else the weigh-ins */
  protected readonly food = inject(ActivatedRoute).snapshot.data['habit'] === 'food-logging';
  protected readonly weekdays = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

  private today = signal(localDay());
  /** YYYY-MM; null for the one that today is in */
  private chosen = signal<string | null>(null);

  protected readonly error = this.food ? this.nutrition.error : this.weighIns.error;
  private marks = computed(() => {
    const [intake, weighIns] = [this.nutrition.intake(), this.weighIns.weighIns()];
    if (this.food) return intake && foodMarks(intake, this.today());
    return weighIns && weighInMarks(weighIns, this.today());
  });
  protected readonly loading = computed(() => !this.marks());

  protected readonly view = computed(() => {
    const marks = this.marks();
    if (!marks) return null;
    const today = this.today();
    const now = today.slice(0, 7);
    const month = this.chosen() ?? now;
    const first = (Array.from(marks.keys())[0] ?? today).slice(0, 7);
    const { days, lead, asked, marked, half } = monthOf(month, marks, today);
    const [name, year] = formatDate(`${month}-01T00:00`, 'MMMM y', 'en-US').split(' ');
    const rows: DetailRow[] = [
      { name: 'Current streak', ...dayCount(currentStreak(marks, today)) },
      { name, value: `${marked} of ${asked}`, unit: 'days' },
      ...(this.food ? [{ name: `Partly logged in ${name}`, ...dayCount(half) }] : []),
    ];
    return {
      figures: [
        { name: 'This week', value: `${daysThisWeek(marks, today)}/7`, unit: 'days' },
        { name: 'Longest streak', ...dayCount(longestStreak(marks)) },
      ],
      week: periodText(mondayOf(today), addDays(mondayOf(today), 6)),
      month: `${name} ${year}`,
      hasPrevious: month > first,
      hasNext: month < now,
      lead,
      days: days.map((day) => ({ ...day, look: lookOf(day, today), label: labelOf(day, today) })),
      rows,
    };
  });

  constructor() {
    addIcons({ chevronBack, chevronForward });
  }

  ionViewWillEnter() {
    this.load();
  }

  protected load() {
    this.today.set(localDay());
    (this.food ? this.nutrition : this.weighIns).refresh();
  }

  protected move(months: -1 | 1) {
    const [year, month] = (this.chosen() ?? this.today()).split('-').map(Number);
    this.chosen.set(formatDate(new Date(year, month - 1 + months, 1), 'yyyy-MM', 'en-US'));
  }
}

const lookOf = ({ date, mark }: MonthDay, today: string) => mark ?? (date > today ? 'later' : 'missed');

function labelOf({ date, mark }: MonthDay, today: string) {
  if (date > today) return longDate(date);
  return `${longDate(date)}, ${mark === 'done' ? 'logged' : mark === 'half' ? 'partly logged' : 'not logged'}`;
}
