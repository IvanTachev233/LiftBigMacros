import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { IonicModule } from '@ionic/angular';
import { EMPTY, catchError, map, throwError } from 'rxjs';
import { CopySource, FoodLogService, LogCopy } from '../../core/food-log.service';
import { localDay } from '../../core/local-date';
import { BottomSheetComponent } from '../../shared/ui/bottom-sheet.component';
import { FIRST_DATE, LAST_DATE, addDays, dayTitle, weekdayDate } from './days';
import { LogSheet } from './log-sheet';

/** A copy and the dates it went to */
export interface MadeCopy extends LogCopy {
  dates: string[];
}

/** What the API answers when a chosen entry, or every entry of the day, was deleted meanwhile */
export const nothingToCopy = ({ status }: HttpErrorResponse) => status === 404 || status === 400;

/**
 * Copies entries or a day to every date picked in the calendar, where today
 * and tomorrow also have a button. Confirms with the copy; closes as 'gone'
 * when there is nothing left to copy.
 */
@Component({
  selector: 'app-copy-sheet',
  template: `
    <app-bottom-sheet
      [title]="title"
      [helper]="helper"
      [primaryLabel]="primaryLabel()"
      [primaryDisabled]="!picked().length || saving()"
      [saving]="saving()"
      (primary)="copyTo(picked())"
    >
      <div class="shortcuts">
        @for (date of shortcuts; track date) {
          <ion-button
            class="btn-secondary"
            [class.chosen]="picked().includes(date)"
            [attr.aria-pressed]="picked().includes(date)"
            [disabled]="saving()"
            (click)="toggle(date)"
          >
            <span class="shortcut">
              <span>{{ dayTitle(date, today) }}</span>&ngsp;
              <span class="shortcut-date">{{ weekdayDate(date) }}</span>
            </span>
          </ion-button>
        }
      </div>
      <div class="days" [attr.inert]="saving() ? '' : null">
        <ion-datetime
          presentation="date"
          locale="en-GB"
          aria-label="Days to copy to"
          [multiple]="true"
          [firstDayOfWeek]="1"
          [min]="firstDate"
          [max]="lastDate"
          [value]="picked()"
          [isDateEnabled]="isDateEnabled"
          (ionChange)="pick($any($event))"
        ></ion-datetime>
      </div>
      @if (error()) {
        <p class="field-error" role="alert">{{ error() }}</p>
      }
    </app-bottom-sheet>
  `,
  styles: `
    .shortcuts {
      display: flex;
      gap: 10px;

      ion-button {
        flex: 1;
      }
    }

    .shortcut {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .shortcut-date {
      font-size: var(--fs-caption);
      color: var(--text-2);
    }

    .chosen {
      --background: var(--text);
      --background-activated: var(--text);
      --background-hover: var(--text);
      --border-color: var(--text);
      --color: var(--bg);

      .shortcut-date {
        color: inherit;
      }
    }

    .days {
      display: flex;
      justify-content: center;
    }

    ion-datetime {
      --background: var(--surface);
      max-width: 100%;
    }
  `,
  standalone: true,
  imports: [IonicModule, BottomSheetComponent],
})
export class CopySheetComponent extends LogSheet implements OnInit {
  private log = inject(FoodLogService);

  source!: CopySource;
  title!: string;
  /** What is copied */
  helper!: string;

  protected readonly firstDate = FIRST_DATE;
  protected readonly lastDate = LAST_DATE;
  protected readonly dayTitle = dayTitle;
  protected readonly weekdayDate = weekdayDate;
  /** Any but the day that is copied */
  protected isDateEnabled = (date: string) => date.slice(0, 10) !== this.from;
  private from: string | null = null;
  // Once: the buttons go to the dates they show, also past midnight
  protected readonly today = localDay();
  protected shortcuts = [this.today, addDays(this.today, 1)];

  protected readonly picked = signal<string[]>([]);
  protected readonly primaryLabel = computed(() => {
    const [first, ...others] = this.picked();
    if (!first) return 'Copy to chosen days';
    return `Copy to ${others.length ? `${others.length + 1} days` : weekdayDate(first)}`;
  });

  ngOnInit() {
    if (!('fromDate' in this.source)) return;
    this.from = this.source.fromDate;
    this.shortcuts = this.shortcuts.filter((date) => date !== this.from);
  }

  protected pick({ detail }: CustomEvent<{ value?: string | string[] | null }>) {
    const value = detail.value ?? [];
    this.picked.set((Array.isArray(value) ? value : [value]).map((date) => date.slice(0, 10)));
  }

  protected toggle(date: string) {
    this.picked.update((picked) =>
      picked.includes(date) ? picked.filter((other) => other !== date) : [...picked, date].sort(),
    );
  }

  protected copyTo(dates: string[]) {
    if (this.saving() || !dates.length) return;
    this.save(
      this.log.copy(this.source, dates).pipe(
        map((copy): MadeCopy => ({ ...copy, dates })),
        catchError((err: HttpErrorResponse) => {
          if (!nothingToCopy(err)) return throwError(() => err);
          this.close('gone');
          return EMPTY;
        }),
      ),
    );
  }
}
