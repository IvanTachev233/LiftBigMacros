import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FoodLogService } from '../../core/food-log.service';
import { BottomSheetComponent } from '../../shared/ui/bottom-sheet.component';
import { NO_QUICK_ADD, readQuickAdd } from './amount';
import { LogSheet } from './log-sheet';
import { QuickAddFieldsComponent } from './quick-add-fields.component';

/** Adds calories without a food to the log; confirms with the new entry */
@Component({
  selector: 'app-quick-add-sheet',
  template: `
    <app-bottom-sheet
      title="Quick add"
      primaryLabel="Add"
      [primaryDisabled]="!quickAdd() || saving()"
      [saving]="saving()"
      (primary)="add()"
    >
      <form [attr.inert]="saving() ? '' : null" (ngSubmit)="add()">
        <app-quick-add-fields [(text)]="text" />
        @if (error()) {
          <p class="field-error" role="alert">{{ error() }}</p>
        }
        <!-- For Enter: the sheet's own button is outside the form -->
        <button type="submit" hidden></button>
      </form>
    </app-bottom-sheet>
  `,
  standalone: true,
  imports: [FormsModule, BottomSheetComponent, QuickAddFieldsComponent],
})
export class QuickAddSheetComponent extends LogSheet {
  private log = inject(FoodLogService);

  date!: string;
  time!: string;

  protected readonly text = signal(NO_QUICK_ADD);
  protected readonly quickAdd = computed(() => readQuickAdd(this.text()).quickAdd);

  protected add() {
    const quickAdd = this.quickAdd();
    if (!quickAdd || this.saving()) return;
    this.save(this.log.quickAdd({ date: this.date, time: this.time, ...quickAdd }));
  }
}
