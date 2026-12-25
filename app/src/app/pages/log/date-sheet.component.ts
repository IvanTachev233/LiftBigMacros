import { Component } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { localDay } from '../../core/local-date';
import { BottomSheetComponent } from '../../shared/ui/bottom-sheet.component';
import { FIRST_DATE, LAST_DATE } from './days';
import { LogSheet } from './log-sheet';

/** Chooses the day to show; confirms with its date */
@Component({
  selector: 'app-date-sheet',
  template: `
    <app-bottom-sheet title="Choose a date" primaryLabel="Today" (primary)="today()">
      <ion-datetime
        presentation="date"
        locale="en-GB"
        [firstDayOfWeek]="1"
        [min]="firstDate"
        [max]="lastDate"
        [value]="date"
        (ionChange)="choose($any($event))"
      ></ion-datetime>
    </app-bottom-sheet>
  `,
  styles: `
    ion-datetime {
      --background: var(--surface);
      align-self: center;
      max-width: 100%;
    }
  `,
  standalone: true,
  imports: [IonicModule, BottomSheetComponent],
})
export class DateSheetComponent extends LogSheet {
  date!: string;

  protected readonly firstDate = FIRST_DATE;
  protected readonly lastDate = LAST_DATE;

  protected choose(event: CustomEvent<{ value: string }>) {
    // Turning the wheels of the month and year changes the date too
    const picker = event.target as HTMLElement;
    if (picker.classList.contains('month-year-picker-open')) return;
    this.close('confirm', event.detail.value.slice(0, 10));
  }

  protected today() {
    this.close('confirm', localDay());
  }
}
