import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { IonicModule } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { Observable } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import {
  FoodImport,
  HistoryImport,
  ImportCounts,
  ImportService,
  MAX_EXPORT_MB,
  UnmarkedDays,
  importError,
  unmarkedDays,
} from '../../core/import.service';
import { importBox } from '../../shared/ui/icons';
import { shortDate } from '../log/days';

type Part = 'history' | 'foods';

/**
 * Imports the history and the foods from the export of another app: one file,
 * chosen once for both. (wording: draft — Ivan to confirm)
 */
@Component({
  selector: 'app-import',
  templateUrl: './import.page.html',
  styleUrls: ['./import.page.scss'],
  standalone: true,
  imports: [IonicModule, DecimalPipe],
})
export class ImportPage {
  private imports = inject(ImportService);
  private authService = inject(AuthService);

  /**
   * A workbook. The last one is what Android calls a file it knows no type of,
   * which its chooser would else not let the user take; the API checks the file.
   */
  protected readonly accept = [
    '.xlsx',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/octet-stream',
  ].join(',');

  protected readonly file = signal<File | null>(null);
  protected readonly fileError = signal('');
  /** What is being imported */
  protected readonly busy = signal<Part | null>(null);
  protected readonly error = signal<{ part: Part; text: string } | null>(null);
  /** For how many days the user has to say how they count */
  protected readonly question = signal<number | null>(null);
  protected readonly history = signal<HistoryImport | null>(null);
  protected readonly foods = signal<FoodImport | null>(null);

  protected readonly historyRows = computed(() => {
    const history = this.history();
    const row = (label: string, count: Exclude<keyof ImportCounts, 'leftOut'>) =>
      history && { label, weighIns: history.weighIns[count], days: history.days[count] };
    return [
      row('Added', 'added'),
      row('Updated', 'updated'),
      row('Unchanged', 'unchanged'),
      row('Kept as you entered them', 'kept'),
    ].filter((shown) => shown !== null);
  });
  protected readonly historyLeftOut = computed(() => {
    const history = this.history();
    if (!history) return [];
    const named = (name: string, { leftOut }: ImportCounts) =>
      leftOut.map(({ date, reason }) => ({ name: `${name}, ${shortDate(date)}`, reason }));
    return [...named('Weigh-in', history.weighIns), ...named('Food', history.days)];
  });

  constructor() {
    addIcons({ importBox });
    // What the page shows belongs to the user who was signed in
    effect(() => {
      this.authService.currentUser()?.id;
      untracked(() => this.take(null));
    });
  }

  protected async choose(input: HTMLInputElement) {
    const chosen = input.files?.[0];
    // Or choosing the same file again would change nothing
    input.value = '';
    if (!chosen) return;
    this.take(null);
    if (chosen.size > MAX_EXPORT_MB * 1024 * 1024) {
      this.fileError.set(`This file is too big: the most is ${MAX_EXPORT_MB} MB.`);
      return;
    }
    try {
      // Read once: it can be sent three times, and a phone may not give a file
      // from a cloud drive again
      this.take(new File([await chosen.arrayBuffer()], chosen.name, { type: chosen.type }));
    } catch {
      this.fileError.set("This file couldn't be read. Save it on this device and choose it again.");
    }
  }

  protected importHistory(unmarked?: UnmarkedDays) {
    this.history.set(null);
    this.question.set(null);
    this.run('history', (file) => this.imports.history(file, unmarked), this.history);
  }

  protected importFoods() {
    this.foods.set(null);
    this.run('foods', (file) => this.imports.foods(file), this.foods);
  }

  private run<T>(part: Part, send: (file: File) => Observable<T>, result: { set(answer: T): void }) {
    const file = this.file();
    if (!file || this.busy()) return;
    this.busy.set(part);
    this.error.set(null);
    send(file).subscribe({
      next: (answer) => {
        this.busy.set(null);
        result.set(answer);
      },
      error: (err: HttpErrorResponse) => {
        this.busy.set(null);
        const days = unmarkedDays(err);
        if (days === null) this.error.set({ part, text: importError(err) });
        else this.question.set(days);
      },
    });
  }

  /** Another file, or none, and nothing left of the one before */
  private take(file: File | null) {
    this.file.set(file);
    this.fileError.set('');
    this.busy.set(null);
    this.error.set(null);
    this.question.set(null);
    this.history.set(null);
    this.foods.set(null);
  }
}
