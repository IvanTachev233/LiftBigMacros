import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { filter } from 'rxjs';
import { CheckInsService } from '../../core/check-ins.service';
import { DashboardService } from '../../core/dashboard.service';
import { ExpenditureService } from '../../core/expenditure.service';
import { GoalsService } from '../../core/goals.service';
import { localDay } from '../../core/local-date';
import { NutrientTargetsService } from '../../core/nutrient-targets.service';
import { NutritionService } from '../../core/nutrition.service';
import { WeighInsService } from '../../core/weigh-ins.service';
import { FullModalService } from '../../shared/ui/full-modal.service';
import { LargeTitleComponent } from '../../shared/ui/large-title.component';
import { LoadStateComponent } from '../../shared/ui/load-state.component';
import { NoticeService } from '../../shared/ui/notice.service';
import { TabHeaderComponent } from '../../shared/ui/tab-header.component';
import { CardData, cardView } from './card-view';
import { DashCardComponent } from './dash-card.component';
import { DashboardEditorComponent } from './dashboard-editor.component';
import { cardTitle, groupName, layoutOf } from './layout';
import { TodayCardComponent } from './today-card.component';

/** The first tab: what there is to do today, and the cards in the order the user gave them */
@Component({
  selector: 'app-dashboard',
  templateUrl: './dashboard.page.html',
  styleUrls: ['./dashboard.page.scss'],
  standalone: true,
  imports: [
    IonicModule,
    RouterLink,
    TabHeaderComponent,
    LargeTitleComponent,
    LoadStateComponent,
    TodayCardComponent,
    DashCardComponent,
  ],
})
export class DashboardPage {
  private dashboard = inject(DashboardService);
  private checkIns = inject(CheckInsService);
  private weighIns = inject(WeighInsService);
  private expenditure = inject(ExpenditureService);
  private goals = inject(GoalsService);
  private nutrition = inject(NutritionService);
  private targets = inject(NutrientTargetsService);
  private fullModal = inject(FullModalService);
  private notices = inject(NoticeService);
  private router = inject(Router);

  private today = signal(localDay());
  private entering = false;
  private editing = false;

  protected readonly cardTitle = cardTitle;
  protected readonly groupName = groupName;
  protected readonly cardView = cardView;

  protected readonly loaded = this.dashboard.loaded;
  protected readonly error = computed(
    () =>
      this.dashboard.error() ||
      this.checkIns.error() ||
      this.weighIns.error() ||
      this.expenditure.error() ||
      this.goals.error() ||
      this.nutrition.error() ||
      this.targets.error(),
  );
  protected readonly groups = computed(() =>
    layoutOf(this.dashboard.groups()).filter(({ cards }) => cards.length),
  );
  protected readonly data = computed<CardData>(() => ({
    today: this.today(),
    expenditure: this.expenditure.expenditure(),
    trend: this.weighIns.trend(),
    weighIns: this.weighIns.weighIns(),
    goals: this.goals.all(),
    goal: this.goals.on(this.today()),
    intake: this.nutrition.intake(),
    nutrition: this.nutrition.today(),
    targets: this.targets.all(),
    checkIn: this.checkIns.waiting() ?? null,
  }));

  /** To be edited as soon as its cards have what they show */
  private editAsked = signal(false);
  private filled = computed(() => {
    const { expenditure, trend, goals, intake, targets } = this.data();
    return this.loaded() && (!!this.error() || !!(expenditure && trend && goals && intake && targets));
  });

  constructor() {
    // From More. The page is made before this event, but is only told that it is entered after it
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(({ urlAfterRedirects }) => {
        const state = this.router.getCurrentNavigation()?.extras.state;
        if (urlAfterRedirects === '/dashboard' && state?.['edit']) this.editAsked.set(true);
      });
    effect(() => {
      if (!this.editAsked() || !this.filled()) return;
      this.editAsked.set(false);
      untracked(() => void this.edit());
    });
    // They come back by themselves with the app or the connection, and the rest with them
    this.weighIns.refreshed
      .pipe(
        filter(() => this.entering || this.router.url === '/dashboard'),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        this.today.set(localDay());
        this.goals.refresh();
        this.nutrition.refresh();
        this.targets.refresh();
        this.dashboard.refresh();
        this.checkIns.refresh();
      });
  }

  ionViewWillEnter() {
    this.load();
  }

  protected load() {
    // Ionic calls this before the router has the new address
    this.entering = true;
    this.weighIns.refresh();
    this.entering = false;
  }

  protected async edit() {
    if (this.editing) return;
    this.editing = true;
    this.notices.clear();
    try {
      await this.fullModal.open(DashboardEditorComponent, { label: 'Edit Dashboard', props: { data: this.data() } });
    } finally {
      this.editing = false;
    }
  }
}
