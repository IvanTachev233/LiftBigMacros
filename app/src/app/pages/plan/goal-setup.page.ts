import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, ElementRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { IonRouterOutlet, IonicModule, NavController, Platform } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { AuthService } from '../../core/auth.service';
import { BodyDataService } from '../../core/body-data.service';
import { ExpenditureService } from '../../core/expenditure.service';
import { Basis, GoalKind, MAINTAIN_KCAL, MAINTAIN_KG, MacroStyle } from '../../core/goal-rules';
import { GoalsService } from '../../core/goals.service';
import { localDay } from '../../core/local-date';
import { saveError } from '../../core/save-error';
import { WeighInsService } from '../../core/weigh-ins.service';
import { back, gain, lose, maintain } from '../../shared/ui/icons';
import { NoticeBoxComponent } from '../../shared/ui/notice-box.component';
import { shortDate } from '../log/days';
import { WeighInActionsService } from '../trends/weigh-in-actions.service';
import { weightText } from '../trends/weight-text';
import { GoalForm, formOf, newForm, readGoal } from './goal-form';
import { endDate, trendOn } from './goal-progress';
import { GOAL_NAMES, STYLE_NAMES, plainNumber } from './goal-text';
import { MacroSplitComponent } from './macro-split.component';
import { SpeedPickerComponent } from './speed-picker.component';
import { WeightStepperComponent } from './weight-stepper.component';

// Above the app's own handling of Android's back button (1), below open menus and sheets (99 and 100)
const BACK_BUTTON_PRIORITY = 2;

/** Four steps to a new goal, or through the one that holds to change it. Nothing is saved before the last */
@Component({
  selector: 'app-goal-setup',
  templateUrl: './goal-setup.page.html',
  styleUrls: ['./goal-setup.page.scss'],
  standalone: true,
  imports: [IonicModule, MacroSplitComponent, NoticeBoxComponent, SpeedPickerComponent, WeightStepperComponent],
})
export class GoalSetupPage {
  private goals = inject(GoalsService);
  private weighIns = inject(WeighInsService);
  private expenditure = inject(ExpenditureService);
  private bodyData = inject(BodyDataService);
  private navController = inject(NavController);
  private outlet = inject(IonRouterOutlet, { optional: true });
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly weighInActions = inject(WeighInActionsService);

  protected readonly editing = inject(ActivatedRoute).snapshot.data['edit'] === true;
  protected readonly step = signal(1);
  protected readonly lastStep = 4;

  protected readonly kinds = [
    { id: 'LOSE', icon: 'lose' },
    { id: 'MAINTAIN', icon: 'maintain' },
    { id: 'GAIN', icon: 'gain' },
  ] as const;
  protected readonly styles = ['HIGH_CARB', 'HIGH_PROTEIN', 'HIGH_FAT', 'CUSTOM'] as const;
  protected readonly goalNames = GOAL_NAMES;
  protected readonly styleNames = STYLE_NAMES;
  protected readonly weightText = weightText;
  protected readonly plain = plainNumber;
  protected readonly shortDate = shortDate;

  protected readonly error = computed(
    () => this.goals.error() || this.weighIns.error() || this.expenditure.error() || this.bodyData.error(),
  );
  /** Null until it is loaded; `missing` without a weigh-in to go by */
  protected readonly basis = computed<Basis | 'missing' | null>(() => {
    const expenditure = this.expenditure.expenditure();
    const trend = this.weighIns.trend();
    const body = this.bodyData.bodyData();
    if (!expenditure || !trend || !body || !this.goals.all()) return null;
    const { days } = expenditure;
    if (!days.length || !trend.length) return 'missing';
    return {
      expenditureKcal: days[days.length - 1].estimateKcal,
      trendWeightKg: trend[trend.length - 1].trendWeightKg,
      sex: body.sex,
    };
  });
  /** The goal that holds */
  protected readonly current = computed(() => this.goals.all()?.[0] ?? null);

  form: GoalForm | null = null;
  protected saving = false;
  protected saveFailed = '';

  constructor() {
    addIcons({ back, gain, lose, maintain });
    this.load();

    const user = inject(AuthService).currentUser;
    const openedBy = user()?.id;
    effect(() => {
      const id = user()?.id;
      // Signing out opens Login itself
      if (id && id !== openedBy) void this.navController.navigateRoot('/plan');
    });
    // Once: what is loaded again later doesn't undo what was chosen
    effect(() => {
      const basis = this.basis();
      if (this.form || !basis || basis === 'missing') return;
      const current = untracked(this.current);
      this.form = this.editing && current ? formOf(current, basis) : newForm(basis);
    });

    // Back goes one step back, not out of the steps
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
    this.goals.refresh();
    this.weighIns.refresh();
    if (!this.bodyData.bodyData()) this.bodyData.load().subscribe();
  }

  protected read(form: GoalForm, basis: Basis) {
    return readGoal(form, basis);
  }

  protected canGoOn(form: GoalForm, basis: Basis): boolean {
    const { targetProblem, speedProblem, nothingLeft, choice } = readGoal(form, basis);
    if (this.step() === 1) return !!form.kind;
    if (this.step() === 2) return !targetProblem && !speedProblem && !nothingLeft;
    return !!choice;
  }

  protected next() {
    this.show(this.step() + 1);
  }

  protected previous() {
    if (!this.saving) this.show(this.step() - 1);
  }

  private show(step: number) {
    if (this.form) this.form.typing = null;
    this.saveFailed = '';
    this.step.set(step);
    // The next step from its top, for a screen reader too, which would stay on the button
    setTimeout(() => {
      const el = this.host.nativeElement.querySelector<HTMLElement>('.step');
      el?.focus({ preventScroll: true });
      el?.scrollIntoView();
    });
  }

  protected chooseKind(form: GoalForm, kind: GoalKind) {
    form.kind = kind;
  }

  protected chooseStyle(form: GoalForm, style: MacroStyle) {
    form.style = style;
  }

  protected endOf(leftKg: number | null, speed: number | null) {
    return leftKg === null || !speed ? '–' : shortDate(endDate(localDay(), leftKg, speed));
  }

  protected range(value: number, by: 'kcal' | 'kg') {
    return by === 'kcal'
      ? `${plainNumber(value - MAINTAIN_KCAL, 0)}–${plainNumber(value + MAINTAIN_KCAL, 0)}`
      : `${weightText(value - MAINTAIN_KG)}–${weightText(value + MAINTAIN_KG)}`;
  }

  /** "0.2 kg below your trend weight" */
  protected awayFromTrend(targetKg: number, { trendWeightKg }: Basis) {
    const away = weightText(Math.abs(targetKg - trendWeightKg));
    if (away === '0.0') return 'Same as your trend weight';
    return `${away} kg ${targetKg < trendWeightKg ? 'below' : 'above'} your trend weight`;
  }

  protected kcalApart(kcal: number, { expenditureKcal }: Basis) {
    return Math.round(Math.abs(expenditureKcal - kcal) / 5) * 5;
  }

  /** An edited goal keeps the weight it started at */
  protected startKg(form: GoalForm, { trendWeightKg }: Basis) {
    const current = this.current();
    return this.goesOn(form) ? trendOn(this.weighIns.trend()!, current!.since) : trendWeightKg;
  }

  /** A goal of another kind is a new one, also when it was opened to change the old one */
  protected goesOn(form: GoalForm) {
    return this.editing && this.current()?.kind === form.kind;
  }

  protected save(form: GoalForm, basis: Basis) {
    const { choice } = readGoal(form, basis);
    if (!choice || this.saving) return;
    this.saving = true;
    this.saveFailed = '';
    this.goals.save(choice, { edited: this.editing }).subscribe({
      next: () => {
        if (this.outlet?.canGoBack()) void this.outlet.pop();
        else void this.navController.navigateBack('/plan');
      },
      error: (err: HttpErrorResponse) => {
        this.saving = false;
        this.saveFailed = saveError(err);
      },
    });
  }
}
