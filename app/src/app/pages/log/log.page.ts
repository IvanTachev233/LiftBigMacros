import { Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, NavigationError, Router } from '@angular/router';
import { ActionSheetController, IonicModule, NavController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { calendarOutline, ellipsisHorizontal } from 'ionicons/icons';
import { filter, fromEvent, take } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { ConnectionService } from '../../core/connection.service';
import { FoodLogService, LogEntry } from '../../core/food-log.service';
import { FoodsService } from '../../core/foods.service';
import { localDay } from '../../core/local-date';
import { loadError, saveError } from '../../core/save-error';
import { BottomSheetService } from '../../shared/ui/bottom-sheet.service';
import { FullModalService } from '../../shared/ui/full-modal.service';
import { LargeTitleComponent } from '../../shared/ui/large-title.component';
import { NoticeService } from '../../shared/ui/notice.service';
import { OverflowMenuService } from '../../shared/ui/overflow-menu.service';
import { TabHeaderComponent } from '../../shared/ui/tab-header.component';
import { UndoToastService } from '../../shared/ui/undo-toast.service';
import { WeekStripComponent } from '../../shared/ui/week-strip.component';
import { WeighInActionsService } from '../trends/weigh-in-actions.service';
import { AddFlowComponent, ReturnWithFood } from './add-flow.component';
import { entryName } from './amount';
import { DateSheetComponent } from './date-sheet.component';
import { FIRST_DATE, LAST_DATE, addDays, dayTitle, fullDate, mondayOf, weekFrom } from './days';
import { EntryRowComponent } from './entry-row.component';
import { EntrySheetComponent } from './entry-sheet.component';
import { TotalsBarComponent } from './totals-bar.component';

const NEW_FOOD_URL = '/library/foods/new';

@Component({
  selector: 'app-log',
  templateUrl: './log.page.html',
  styleUrls: ['./log.page.scss'],
  standalone: true,
  imports: [
    IonicModule,
    TabHeaderComponent,
    LargeTitleComponent,
    WeekStripComponent,
    TotalsBarComponent,
    EntryRowComponent,
  ],
})
export class LogPage {
  private log = inject(FoodLogService);
  private foods = inject(FoodsService);
  private authService = inject(AuthService);
  private bottomSheet = inject(BottomSheetService);
  private fullModal = inject(FullModalService);
  private overflowMenu = inject(OverflowMenuService);
  private undoToast = inject(UndoToastService);
  private notices = inject(NoticeService);
  private weighInActions = inject(WeighInActionsService);
  private actionSheetController = inject(ActionSheetController);
  private navController = inject(NavController);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);

  /** The device's day when the page last looked */
  private today = signal(localDay());
  /** Of the week in the strip, which can be another than that of the shown day */
  private monday = signal('');
  /** From opening the add flow until it is closed, a new food made on the way included */
  private adding = false;
  /** The app opened on an older day, the last one loaded, as the API could not be reached */
  private openedOnOlderDay = false;

  protected readonly date = this.log.date;
  protected readonly day = this.log.day;
  protected readonly fromPhone = this.log.fromPhone;
  protected readonly loadFailed = signal('');

  protected readonly title = computed(() => dayTitle(this.date(), this.today()));
  protected readonly fullDate = computed(() => fullDate(this.date()));
  protected readonly weeks = computed(() =>
    [-7, 0, 7].map((days) => weekFrom(addDays(this.monday(), days), this.today())),
  );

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
    addIcons({ calendarOutline, ellipsisHorizontal });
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
      // Ionic would leave the menu open over Login when the session ends
      void this.actionSheetController.getTop().then((menu) => menu?.dismiss());
      // Someone else can take over the session in another tab while this page is open
      if (userId) untracked(() => this.load());
    });
  }

  ionViewWillEnter() {
    this.comeBack();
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
    const partlyLogged = !this.day()!.partlyLogged;
    const text = `Mark as ${partlyLogged ? 'partly' : 'fully'} logged`;
    if (!(await this.overflowMenu.open([{ id: 'mark', text }]))) return;
    this.log.markPartlyLogged(partlyLogged).subscribe({
      error: (err: HttpErrorResponse) => this.notices.error(saveError(err)),
    });
  }

  protected async openEntry(entry: LogEntry) {
    const { role } = await this.bottomSheet.open(EntrySheetComponent, { label: entryName(entry), props: { entry } });
    if (role === 'delete') this.delete(entry);
  }

  protected delete(entry: LogEntry) {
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

  private async openAddFlow(returning: ReturnWithFood | null) {
    this.adding = true;
    const { role, data } = await this.fullModal.open<string>(AddFlowComponent, {
      label: 'Add food',
      props: { returning },
    });
    if (role !== 'new-food') {
      this.adding = false;
      return;
    }
    const left = { known: this.foods.foods(), time: data! };
    // Not ionViewWillEnter, which Ionic leaves out for a tab below another page
    this.router.events
      .pipe(
        // An error when the form could not be loaded, as without a connection
        filter(
          (event) =>
            event instanceof NavigationError ||
            (event instanceof NavigationEnd && event.urlAfterRedirects !== NEW_FOOD_URL),
        ),
        take(1),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        // Not when the user went elsewhere from there
        this.adding = this.router.url === '/log';
        if (this.adding) void this.openAddFlow(left);
      });
    void this.navController.navigateForward(NEW_FOOD_URL);
  }

  private show(date: string) {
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
