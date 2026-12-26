import { Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, NavigationError, Router, RouterLink } from '@angular/router';
import { ActionSheetController, IonicModule, NavController, Platform } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { calendarOutline, chevronForward, contrastOutline, ellipsisHorizontal } from 'ionicons/icons';
import { filter, fromEvent, take } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { CheckInsService } from '../../core/check-ins.service';
import { ConnectionService } from '../../core/connection.service';
import { FoodLogService, LogEntry } from '../../core/food-log.service';
import { GoalsService } from '../../core/goals.service';
import { localDay } from '../../core/local-date';
import { loadError, saveError } from '../../core/save-error';
import { BottomSheetService } from '../../shared/ui/bottom-sheet.service';
import { FullModalService } from '../../shared/ui/full-modal.service';
import { calendarCheck, planTab } from '../../shared/ui/icons';
import { LargeTitleComponent } from '../../shared/ui/large-title.component';
import { NoticeService } from '../../shared/ui/notice.service';
import { OverflowAction, OverflowMenuService } from '../../shared/ui/overflow-menu.service';
import { TabHeaderComponent } from '../../shared/ui/tab-header.component';
import { UndoToastService } from '../../shared/ui/undo-toast.service';
import { WeekStripComponent } from '../../shared/ui/week-strip.component';
import { WeighInActionsService } from '../trends/weigh-in-actions.service';
import { AddFlowComponent, LeftFlow } from './add-flow.component';
import { entryName } from './amount';
import { CopyActionsService, entriesText } from './copy-actions.service';
import { DateSheetComponent } from './date-sheet.component';
import { FIRST_DATE, LAST_DATE, addDays, dayTitle, fullDate, mondayOf, weekFrom } from './days';
import { EntryRowComponent } from './entry-row.component';
import { FoodWindowComponent } from './food-window.component';
import { LogOpenerService } from './log-opener.service';
import { TotalsBarComponent } from './totals-bar.component';

// Above the app's own handling of Android's back button (1), below open menus and sheets (99 and 100)
const BACK_BUTTON_PRIORITY = 2;

@Component({
  selector: 'app-log',
  templateUrl: './log.page.html',
  styleUrls: ['./log.page.scss'],
  standalone: true,
  imports: [
    IonicModule,
    RouterLink,
    TabHeaderComponent,
    LargeTitleComponent,
    WeekStripComponent,
    TotalsBarComponent,
    EntryRowComponent,
  ],
})
export class LogPage {
  private log = inject(FoodLogService);
  private goals = inject(GoalsService);
  private checkIns = inject(CheckInsService);
  private authService = inject(AuthService);
  private bottomSheet = inject(BottomSheetService);
  private fullModal = inject(FullModalService);
  private overflowMenu = inject(OverflowMenuService);
  private undoToast = inject(UndoToastService);
  private notices = inject(NoticeService);
  private weighInActions = inject(WeighInActionsService);
  private copyActions = inject(CopyActionsService);
  private opener = inject(LogOpenerService);
  private platform = inject(Platform);
  private actionSheetController = inject(ActionSheetController);
  private navController = inject(NavController);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);

  /** The device's day when the page last looked */
  private today = signal(localDay());
  /** Of the week in the strip, which can be another than that of the shown day */
  private monday = signal('');
  /** From opening the add flow until it is closed, a food edited on the way included */
  private adding = false;
  /** The app opened on an older day, the last one loaded, as the API could not be reached */
  private openedOnOlderDay = false;

  protected readonly date = this.log.date;
  protected readonly day = this.log.day;
  protected readonly fromPhone = this.log.fromPhone;
  protected readonly loadFailed = signal('');
  protected readonly targets = computed(() => this.goals.on(this.date())?.targets ?? null);
  /** Not on a day before the first goal, which can't get any */
  protected readonly withoutGoal = computed(
    () => this.goals.on(this.date())?.targets === null && this.date() >= this.today(),
  );
  /** On today's page only, as it is to be done today */
  protected readonly checkInReady = computed(() => this.isToday() && !!this.checkIns.waiting());
  protected readonly isToday = computed(() => this.date() === this.today());

  protected readonly title = computed(() => dayTitle(this.date(), this.today()));
  protected readonly fullDate = computed(() => fullDate(this.date()));
  protected readonly weeks = computed(() =>
    [-7, 0, 7].map((days) => weekFrom(addDays(this.monday(), days), this.today())),
  );

  /** The ids tapped while selecting entries; null when not selecting */
  protected readonly selection = signal<ReadonlySet<string> | null>(null);
  /** Without those that have left the day since */
  protected readonly chosen = computed(() =>
    (this.day()?.entries ?? []).map(({ id }) => id).filter((id) => this.selection()?.has(id)),
  );
  protected readonly entriesText = entriesText;
  protected readonly copyBusy = this.copyActions.busy;
  // "Copy tomorrow" would read as when to copy, not what (wording: draft — Ivan to confirm)
  protected readonly dayBefore = computed(() => (this.date() === this.today() ? 'yesterday' : 'the day before'));

  /** The entries of each time together */
  protected readonly timeline = computed(() => {
    const times: { time: string; entries: LogEntry[] }[] = [];
    for (const entry of this.day()?.entries ?? []) {
      const last = times[times.length - 1];
      if (last?.time === entry.time) last.entries.push(entry);
      else times.push({ time: entry.time, entries: [entry] });
    }
    return times;
  });

  constructor() {
    addIcons({ calendarCheck, calendarOutline, chevronForward, contrastOutline, ellipsisHorizontal, planTab });
    this.show(this.today());
    // Another app may have been in front past midnight
    fromEvent(document, 'visibilitychange')
      .pipe(
        filter(() => document.visibilityState === 'visible'),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.comeBack());

    const { offline } = inject(ConnectionService);
    let wasOffline = offline();
    effect(() => {
      const back = wasOffline && !offline();
      wasOffline = offline();
      if (back) untracked(() => this.authService.hasSession() && this.comeBack());
    });

    let shownTo = this.authService.currentUser()?.id;
    effect(() => {
      const userId = this.authService.currentUser()?.id;
      if (userId === shownTo) return;
      shownTo = userId;
      this.stopSelecting();
      // Ionic would leave the menu open over Login when the session ends
      void this.actionSheetController.getTop().then((menu) => menu?.dismiss());
      // Someone else can take over the session in another tab while this page is open
      if (userId) untracked(() => this.load());
    });

    const selecting = computed(() => !!this.selection());
    effect((onCleanup) => {
      if (!selecting()) return;
      const back = this.platform.backButton.subscribeWithPriority(BACK_BUTTON_PRIORITY, () => this.stopSelecting());
      onCleanup(() => back.unsubscribe());
    });
  }

  ionViewWillEnter() {
    const asked = this.opener.take();
    // From the Dashboard it is about today, whichever day was shown last
    if (asked && !this.adding) this.showToday();
    else this.comeBack();
    if (asked?.addFood) this.addFood();
  }

  ionViewWillLeave() {
    this.stopSelecting();
  }

  protected load() {
    this.loadFailed.set('');
    const asked = this.date();
    this.log.load().subscribe({
      next: () => {
        if (this.date() !== asked) {
          this.openedOnOlderDay = true;
          this.monday.set(mondayOf(this.date()));
        } else if (!this.fromPhone()) this.leaveOlderDay();
      },
      error: (err: HttpErrorResponse) => this.loadFailed.set(loadError(err)),
    });
    // The day is shown without them when they can't be loaded
    this.goals.load(asked).subscribe({ error: () => undefined });
    this.checkIns.ask();
  }

  /** The API answers again: today, or food would go on the older day by mistake; but not under foods being added */
  private leaveOlderDay() {
    if (!this.openedOnOlderDay || this.adding) return;
    this.openedOnOlderDay = false;
    this.selectDay(localDay());
  }

  protected selectDay(date: string) {
    if (date < FIRST_DATE || date > LAST_DATE) return;
    this.openedOnOlderDay = false;
    this.today.set(localDay());
    this.show(date);
    this.load();
  }

  protected showToday() {
    this.selectDay(localDay());
  }

  protected changeWeek(weeks: number) {
    const monday = addDays(this.monday(), 7 * weeks);
    if (addDays(monday, 6) >= FIRST_DATE && monday <= LAST_DATE) this.monday.set(monday);
  }

  /** A tap on either title, next to its buttons */
  protected titleTapped(event: Event) {
    const target = event.target as Element;
    if (target.closest('ion-toolbar') && !target.closest('button')) void this.chooseDate();
  }

  protected async chooseDate() {
    const props = { date: this.date() };
    const { data } = await this.bottomSheet.open<string>(DateSheetComponent, { label: 'Choose a date', props });
    if (data) this.selectDay(data);
  }

  protected async openMenu() {
    // Midnight may have passed with the page on screen, and copying to tomorrow would then surprise
    this.today.set(localDay());
    const { date, entries, ...day } = this.day()!;
    const partlyLogged = !day.partlyLogged;
    // (wording: draft — Ivan to confirm)
    const copying: OverflowAction[] = [
      { id: 'copy', text: 'Copy day to…' },
      { id: 'select', text: 'Select entries' },
    ];
    const action = await this.overflowMenu.open([
      ...(entries.length ? copying : []),
      { id: 'mark', text: partlyLogged ? 'Mark as partly logged' : 'Mark as logged' },
    ]);
    if (action === 'copy') void this.copyActions.copyDay(date, entries);
    if (action === 'select') this.selection.set(new Set());
    if (action === 'mark') this.markPartlyLogged(partlyLogged);
  }

  protected markPartlyLogged(partlyLogged: boolean) {
    this.log.markPartlyLogged(partlyLogged).subscribe({
      error: (err: HttpErrorResponse) => this.notices.error(saveError(err)),
    });
  }

  protected toggle({ id }: LogEntry) {
    this.selection.update((selection) => {
      const others = [...(selection ?? [])].filter((other) => other !== id);
      return new Set(selection?.has(id) ? others : [...others, id]);
    });
  }

  protected stopSelecting() {
    this.selection.set(null);
  }

  protected async copyChosen() {
    if (await this.copyActions.copyEntries(this.chosen())) this.stopSelecting();
  }

  protected copyDayBefore() {
    const date = this.date();
    this.copyActions.copyDayTo(addDays(date, -1), date);
  }

  protected async openEntry(entry: LogEntry) {
    // It would cover the buttons of the window
    this.notices.clear();
    const props = { entry, date: entry.date };
    const { role } = await this.fullModal.open(FoodWindowComponent, { label: entryName(entry), props });
    if (role === 'delete') this.delete(entry);
  }

  protected delete(entry: LogEntry) {
    // Its own notice comes in the same place
    this.notices.clear();
    void this.undoToast.softDelete({
      title: 'Entry deleted',
      sub: entryName(entry),
      hide: () => this.log.hide(entry.id),
      restore: () => this.log.restore(entry.id),
      commit: () => this.log.delete(entry.id),
      failed: "Couldn't delete the entry",
    });
  }

  protected addWeighIn() {
    // Midnight may have passed with the page on screen
    if (this.today() !== localDay()) this.comeBack();
    void this.weighInActions.add(this.date());
  }

  protected addFood() {
    if (this.adding) return;
    // Midnight may have passed with the page on screen
    if (this.today() !== localDay()) this.comeBack();
    void this.openAddFlow(null);
  }

  private async openAddFlow(returning: LeftFlow | null) {
    // One of a copy would cover the list
    this.notices.clear();
    this.adding = true;
    const { role, data } = await this.fullModal.open<LeftFlow>(AddFlowComponent, {
      label: 'Add food',
      props: { returning },
    });
    if (role !== 'leave' || !data) {
      this.adding = false;
      return;
    }
    // Not ionViewWillEnter, which Ionic leaves out for a tab below another page
    this.router.events
      .pipe(
        // An error when the editor could not be loaded, as without a connection
        filter(
          (event) =>
            event instanceof NavigationError ||
            (event instanceof NavigationEnd && event.urlAfterRedirects !== data.url),
        ),
        take(1),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        // Not when the user went elsewhere from there
        this.adding = this.router.url === '/log';
        if (this.adding) void this.openAddFlow(data);
      });
    void this.navController.navigateForward(data.url);
  }

  private show(date: string) {
    if (date !== this.date()) this.stopSelecting();
    this.log.show(date);
    this.monday.set(mondayOf(date));
  }

  /**
   * Refreshes the day; one that was today when it was last seen gives way to the
   * new today, but not under foods being added to it (draft — Ivan to confirm)
   */
  private comeBack() {
    const today = localDay();
    const showedToday = this.date() === this.today();
    if (showedToday && today !== this.today() && !this.adding) this.show(today);
    this.today.set(today);
    this.load();
  }
}
