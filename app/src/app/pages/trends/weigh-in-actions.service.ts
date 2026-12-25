import { Injectable, inject } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { localDay } from '../../core/local-date';
import { saveError } from '../../core/save-error';
import { WeighIn, WeighInsService } from '../../core/weigh-ins.service';
import { BottomSheetService } from '../../shared/ui/bottom-sheet.service';
import { NoticeService } from '../../shared/ui/notice.service';
import { UndoToastService, toastAnchor } from '../../shared/ui/undo-toast.service';
import { fullDate } from '../log/days';
import { SavedWeighIn, WeighInSheetComponent } from './weigh-in-sheet.component';
import { weightText } from './weight-text';

/** Adding, changing and deleting a weigh-in, the same from every page. (wording: draft — Ivan to confirm) */
@Injectable({ providedIn: 'root' })
export class WeighInActionsService {
  private weighIns = inject(WeighInsService);
  private bottomSheet = inject(BottomSheetService);
  private notices = inject(NoticeService);
  private undoToast = inject(UndoToastService);
  private sheetOpen = false;

  /** Opens the sheet on a day, or on today when that is still to come (draft — Ivan to confirm) */
  async add(day = localDay()) {
    const today = localDay();
    const { role, data } = await this.open('Add weigh-in', { date: day < today ? day : today });
    if (role !== 'confirm' || !data) return;
    // What Undo would put back is not known when the weigh-ins could not be loaded (draft — Ivan to confirm)
    const undo = data.replaced === undefined ? null : () => this.undo(data);
    void this.notices.added(`${weightText(data.saved.weightKg)} kg`, undo, toastAnchor());
  }

  async edit(weighIn: WeighIn) {
    const { role } = await this.open('Edit weigh-in', { date: weighIn.date, weighIn });
    if (role === 'delete') this.delete(weighIn);
  }

  delete(weighIn: WeighIn) {
    // Its Undo could be for this very weigh-in
    this.notices.clear();
    void this.undoToast.softDelete({
      title: 'Weigh-in deleted',
      sub: `${weightText(weighIn.weightKg)} kg, ${fullDate(weighIn.date)}`,
      hide: () => this.weighIns.hide(weighIn),
      restore: () => this.weighIns.restore(weighIn),
      commit: () => this.weighIns.delete(weighIn),
      failed: "Couldn't delete the weigh-in",
    });
  }

  /** One sheet at a time, however often the button is tapped */
  private async open(label: string, props: Record<string, unknown>) {
    if (this.sheetOpen) return {};
    this.sheetOpen = true;
    this.notices.clear();
    try {
      return await this.bottomSheet.open<SavedWeighIn>(WeighInSheetComponent, { label, props });
    } finally {
      this.sheetOpen = false;
    }
  }

  private undo({ saved, replaced }: SavedWeighIn) {
    if (!replaced) this.weighIns.hide(saved);
    (replaced ? this.weighIns.save(replaced) : this.weighIns.delete(saved)).subscribe({
      error: (err: HttpErrorResponse) => {
        this.weighIns.restore(saved);
        void this.notices.error(saveError(err));
      },
    });
  }
}
