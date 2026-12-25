import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { EntryChange, FoodLogService, LogEntry } from '../../core/food-log.service';
import { Values, valuesForGrams } from '../../core/nutrition';
import { BottomSheetComponent } from '../../shared/ui/bottom-sheet.component';
import {
  AmountUnit,
  GRAMS_UNIT,
  NO_QUICK_ADD,
  entryAmount,
  entryName,
  quickAddText,
  readAmount,
  readQuickAdd,
  tooMuch,
  weightOf,
} from './amount';
import { AmountFieldsComponent } from './amount-fields.component';
import { LogSheet } from './log-sheet';
import { QuickAddFieldsComponent } from './quick-add-fields.component';

/**
 * Changes an entry's amount and time; confirms with the entry as saved, or
 * closes as 'delete' for the page to delete it.
 */
@Component({
  selector: 'app-entry-sheet',
  templateUrl: './entry-sheet.component.html',
  styles: `
    form {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .field-error {
      margin: 0;
    }
  `,
  standalone: true,
  imports: [IonicModule, FormsModule, BottomSheetComponent, AmountFieldsComponent, QuickAddFieldsComponent],
})
export class EntrySheetComponent extends LogSheet implements OnInit {
  private log = inject(FoodLogService);

  entry!: LogEntry;

  protected readonly time = signal('');
  protected readonly units = signal<AmountUnit[]>([]);
  protected readonly unit = signal(GRAMS_UNIT);
  protected readonly text = signal('');
  protected readonly quickAdd = signal(NO_QUICK_ADD);
  /** The entry's amount before any change */
  private before = 0;

  /** Null while it is refused */
  private amount = computed(() => {
    const amount = readAmount(this.unit(), this.text());
    return typeof amount === 'number' ? amount : null;
  });

  /** What saving would send; null while something is refused */
  protected readonly change = computed<EntryChange | null>(() => {
    const amount = this.entry.kind === 'QUICK_ADD' ? this.quickAddChange() : this.amountChange();
    if (!amount || !this.time()) return null;
    return this.time() === this.entry.time ? amount : { ...amount, time: this.time() };
  });

  /**
   * Worked out from the entry's rounded values, as the API doesn't give those
   * of 100 g it was logged with, so it can be a little off what will be stored
   */
  protected readonly values = computed<Values | null>(() => {
    const amount = this.amount();
    if (amount === null) return null;
    const { grams, recipe } = this.entry;
    const part = grams === null ? amount / recipe!.servingCount! : weightOf(this.unit(), amount)! / grams;
    // A food and a recipe always have all three macros
    return valuesForGrams(this.entry as Values, this.sameAmount(amount) ? 100 : part * 100);
  });

  protected readonly about = computed(() => {
    const amount = this.amount();
    return amount !== null && !this.sameAmount(amount);
  });

  /** A food is limited by its weight alone */
  protected readonly refused = computed(() => {
    const values = this.values();
    return this.entry.kind === 'RECIPE' && values ? tooMuch(values) : '';
  });

  protected get name(): string {
    return entryName(this.entry);
  }

  ngOnInit() {
    this.time.set(this.entry.time);
    if (this.entry.kind === 'QUICK_ADD') {
      this.quickAdd.set(quickAddText(this.entry));
      return;
    }
    const { units, amount } = entryAmount(this.entry);
    this.units.set(units);
    this.unit.set(units[0]);
    this.text.set(String(amount));
    this.before = amount;
  }

  protected submit() {
    const change = this.change();
    if (!change || this.saving()) return;
    if (Object.keys(change).length) this.save(this.log.change(this.entry.id, change));
    else this.close('cancel');
  }

  protected delete() {
    this.close('delete');
  }

  private sameAmount(amount: number): boolean {
    return amount === this.before && this.unit() === this.units()[0];
  }

  private amountChange(): EntryChange | null {
    const amount = this.amount();
    if (amount === null || this.refused()) return null;
    if (this.sameAmount(amount)) return {};
    return this.unit() === GRAMS_UNIT ? { grams: amount } : { servingCount: amount };
  }

  private quickAddChange(): EntryChange | null {
    const { quickAdd } = readQuickAdd(this.quickAdd());
    if (!quickAdd) return null;
    const { name, kcal, proteinG, fatG, carbsG } = this.entry;
    const before = { name, kcal, proteinG, fatG, carbsG };
    return JSON.stringify(quickAdd) === JSON.stringify(before) ? {} : { quickAdd };
  }
}
