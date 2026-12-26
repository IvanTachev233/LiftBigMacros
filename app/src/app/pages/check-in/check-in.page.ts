import { formatDate } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, ElementRef, computed, effect, inject, signal } from '@angular/core';
import { IonRouterOutlet, IonicModule, NavController, Platform } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { AuthService } from '../../core/auth.service';
import { CheckIn, CheckInsService, Suggestion } from '../../core/check-ins.service';
import { ExpenditureService } from '../../core/expenditure.service';
import { GoalsService } from '../../core/goals.service';
import { localDay } from '../../core/local-date';
import { NutritionService } from '../../core/nutrition.service';
import { saveError } from '../../core/save-error';
import { WeighInsService } from '../../core/weigh-ins.service';
import { back, calendarCheck } from '../../shared/ui/icons';
import { LoadStateComponent } from '../../shared/ui/load-state.component';
import { addDays, mondayOf } from '../log/days';
import { ProgressStepComponent } from './progress-step.component';
import { TargetsStepComponent, changesNothing } from './targets-step.component';
import { WeekStepComponent } from './week-step.component';

// Above the app's own handling of Android's back button (1), below open menus and sheets (99 and 100)
const BACK_BUTTON_PRIORITY = 2;

/** The check-in of the week that is over, in three steps. Nothing but a day's mark is saved before the last button */
@Component({
  selector: 'app-check-in',
  templateUrl: './check-in.page.html',
  standalone: true,
  imports: [IonicModule, LoadStateComponent, ProgressStepComponent, TargetsStepComponent, WeekStepComponent],
})
export class CheckInPage {
  protected readonly checkIns = inject(CheckInsService);
  protected readonly nutrition = inject(NutritionService);
  protected readonly weighIns = inject(WeighInsService);
  private expenditure = inject(ExpenditureService);
  private goals = inject(GoalsService);
  private navController = inject(NavController);
  private outlet = inject(IonRouterOutlet, { optional: true });
  private host = inject<ElementRef<HTMLElement>>(ElementRef);

  private today = localDay();
  protected readonly step = signal(1);
  protected readonly lastStep = 3;
  /** The day whose mark is being saved */
  protected readonly marking = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly failed = signal('');

  /** What the page shows of the check-in and the goal; `goal` is since the day it was set */
  private current = computed(() => ({
    checkIn: this.checkIns.waiting() ?? null,
    dayGoal: this.goals.on(this.today),
    goal: this.goals.all()?.[0] ?? null,
  }));
  /** As it was answered: it stays on screen like that until the page has gone */
  private answered = signal<ReturnType<typeof this.current> | null>(null);
  private shown = computed(() => this.answered() ?? this.current());
  protected readonly checkIn = computed(() => this.shown().checkIn);
  protected readonly dayGoal = computed(() => this.shown().dayGoal);
  protected readonly goal = computed(() => this.shown().goal);
  /** At the target weight it is offered to maintain, in place of the goal */
  protected readonly reached = computed(() => {
    const { suggestion } = this.checkIn() ?? {};
    return !!suggestion && suggestion.kind !== this.dayGoal()?.goal?.kind;
  });
  protected readonly unchanged = computed(() => {
    const [suggestion, dayGoal] = [this.checkIn()?.suggestion, this.dayGoal()];
    return !!suggestion && !!dayGoal && changesNothing(suggestion, dayGoal);
  });
  protected readonly ready = computed(
    () =>
      !!this.nutrition.intake() &&
      !!this.weighIns.trend() &&
      !!this.expenditure.expenditure() &&
      !!this.dayGoal() &&
      !!this.goals.all(),
  );
  protected readonly error = computed(
    () =>
      this.checkIns.error() ||
      this.nutrition.error() ||
      this.weighIns.error() ||
      this.expenditure.error() ||
      this.goals.error(),
  );

  protected readonly weekAgoKcal = computed(() => {
    const weekAgo = addDays(this.today, -7);
    return this.expenditure.expenditure()?.days.find(({ date }) => date === weekAgo)?.estimateKcal ?? null;
  });
  protected readonly burnedMoreKcal = computed(() => {
    const [now, weekAgo] = [this.checkIn()?.progress.expenditure, this.weekAgoKcal()];
    return now && weekAgo !== null ? now.estimateKcal - weekAgo : null;
  });
  protected readonly nextDay = () => formatDate(`${addDays(mondayOf(localDay()), 7)}T00:00`, 'EEEE d MMMM', 'en-US');

  constructor() {
    addIcons({ back, calendarCheck });
    this.load();

    const user = inject(AuthService).currentUser;
    const openedBy = user()?.id;
    effect(() => {
      const id = user()?.id;
      // Signing out opens Login itself
      if (id && id !== openedBy) void this.navController.navigateRoot('/dashboard');
    });

    // Back goes one step back, not out of the check-in
    const platform = inject(Platform);
    const isInside = computed(() => this.step() > 1);
    effect((onCleanup) => {
      const inside = isInside();
      if (this.outlet) this.outlet.swipeGesture = !inside && platform.is('ios');
      if (!inside) return;
      const button = platform.backButton.subscribeWithPriority(BACK_BUTTON_PRIORITY, () => this.previous());
      onCleanup(() => button.unsubscribe());
    });
    inject(DestroyRef).onDestroy(() => {
      if (this.outlet) this.outlet.swipeGesture = platform.is('ios');
    });
  }

  protected load() {
    this.checkIns.refresh();
    this.nutrition.refresh();
    this.weighIns.refresh();
    this.goals.refresh();
  }

  protected next() {
    this.show(this.step() + 1);
  }

  protected previous() {
    if (!this.saving()) this.show(this.step() - 1);
  }

  private show(step: number) {
    this.failed.set('');
    this.step.set(step);
    // The next step from its top, for a screen reader too, which would stay on the button
    setTimeout(() => {
      const el = this.host.nativeElement.querySelector<HTMLElement>('.step');
      el?.focus({ preventScroll: true });
      el?.scrollIntoView();
    });
  }

  protected mark(date: string, partlyLogged: boolean) {
    if (this.marking()) return;
    this.marking.set(date);
    this.failed.set('');
    this.checkIns.markPartlyLogged(date, partlyLogged).subscribe({
      next: () => {
        this.marking.set(null);
        const day = this.checkIn()?.days.find((shown) => shown.date === date);
        // (wording: draft — Ivan to confirm)
        if (!partlyLogged && day?.state === 'PARTLY_LOGGED') {
          this.failed.set('This mark came with your import, so it stays.');
        }
      },
      error: (err: HttpErrorResponse) => {
        this.marking.set(null);
        this.failed.set(saveError(err));
      },
    });
  }

  protected accept(checkIn: CheckIn, suggestion: Suggestion) {
    if (this.saving()) return;
    this.start();
    this.checkIns.accept(checkIn, suggestion).subscribe({
      next: () => this.leave(),
      error: (err: HttpErrorResponse) => this.stop(err),
    });
  }

  protected decline(checkIn: CheckIn, { newGoal = false } = {}) {
    if (this.saving()) return;
    this.start();
    this.checkIns.decline(checkIn).subscribe({
      next: () => (newGoal ? void this.navController.navigateRoot('/plan/new-goal') : this.leave()),
      error: (err: HttpErrorResponse) => this.stop(err),
    });
  }

  private start() {
    this.saving.set(true);
    this.failed.set('');
    this.answered.set(this.current());
  }

  private stop(err: HttpErrorResponse) {
    this.saving.set(false);
    this.answered.set(null);
    if (err.status !== 409) {
      this.failed.set(saveError(err));
      return;
    }
    // Something was logged, or it was answered elsewhere, since it was shown
    // (wording: draft — Ivan to confirm)
    this.failed.set('Something changed since you opened this. Look at it again.');
    this.load();
  }

  private leave() {
    if (this.outlet?.canGoBack()) void this.outlet.pop();
    else void this.navController.navigateBack('/dashboard');
  }
}
