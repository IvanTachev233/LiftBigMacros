import { Injectable, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { finalize } from 'rxjs';
import { CopySource, FoodLogService, LogEntry } from '../../core/food-log.service';
import { localDay } from '../../core/local-date';
import { saveError } from '../../core/save-error';
import { BottomSheetService } from '../../shared/ui/bottom-sheet.service';
import { NoticeService } from '../../shared/ui/notice.service';
import { toastAnchor } from '../../shared/ui/undo-toast.service';
import { CopySheetComponent, MadeCopy, nothingToCopy } from './copy-sheet.component';
import { dayInSentence, fullDate } from './days';

export const entriesText = (count: number) => `${count} ${count === 1 ? 'entry' : 'entries'}`;

/** Copying entries and days, and its notice with Undo. (wording: draft — Ivan to confirm) */
@Injectable({ providedIn: 'root' })
export class CopyActionsService {
  private log = inject(FoodLogService);
  private bottomSheet = inject(BottomSheetService);
  private notices = inject(NoticeService);
  private copying = signal(false);

  /** From opening the sheet until it is closed, or until a copy without one has ended */
  readonly busy = this.copying.asReadonly();

  /** Asks for the days; true when it was copied */
  copyEntries(entryIds: string[]): Promise<boolean> {
    return this.choose({ entryIds }, `Copy ${entriesText(entryIds.length)} to`, fullDate(this.log.date()));
  }

  async copyDay(date: string, entries: LogEntry[]) {
    await this.choose({ fromDate: date }, 'Copy day to', `${fullDate(date)}, ${entriesText(entries.length)}`);
  }

  /** At once, without asking */
  copyDayTo(fromDate: string, date: string) {
    if (this.busy()) return;
    this.copying.set(true);
    this.notices.clear();
    const dates = [date];
    this.log
      .copy({ fromDate }, dates)
      .pipe(finalize(() => this.copying.set(false)))
      .subscribe({
        next: (copy) => this.showNotice({ ...copy, dates }, true),
        error: (err: HttpErrorResponse) =>
          this.notices.error(
            nothingToCopy(err)
              ? `There is nothing to copy from ${dayInSentence(fromDate, localDay())}.`
              : saveError(err),
          ),
      });
  }

  private async choose(source: CopySource, title: string, helper: string): Promise<boolean> {
    if (this.busy()) return false;
    this.copying.set(true);
    // It would cover the button of the sheet
    this.notices.clear();
    try {
      const props = { source, title, helper };
      const { role, data } = await this.bottomSheet.open<MadeCopy>(CopySheetComponent, { label: title, props });
      if (role === 'gone') {
        void this.notices.error('Nothing was copied. An entry was deleted meanwhile, maybe on another device.');
        this.log.load().subscribe({ error: () => undefined });
      }
      if (role !== 'confirm' || !data) return false;
      this.showNotice(data, 'fromDate' in source);
      return true;
    } finally {
      this.copying.set(false);
    }
  }

  private showNotice(copy: MadeCopy, wholeDay: boolean) {
    const { entries, dates } = copy;
    const where = dates.length === 1 ? dayInSentence(dates[0], localDay()) : `${dates.length} days`;
    const what = wholeDay ? 'Day' : entriesText(entries / dates.length);
    void this.notices.copied(`${what} copied to ${where}`, () => this.undo(copy, wholeDay), toastAnchor());
  }

  private undo(copy: MadeCopy, wholeDay: boolean) {
    this.log.undoCopy(copy.id, copy.dates).subscribe({
      error: (err: HttpErrorResponse) => {
        void this.notices.error(saveError(err));
        // Nothing else removes a copy to many days at once (draft — Ivan to confirm)
        this.showNotice(copy, wholeDay);
      },
    });
  }
}
