import { Component, computed, input, output } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { checkmark } from 'ionicons/icons';
import { CheckIn, DayState } from '../../core/check-ins.service';
import { IntakeDay } from '../../core/nutrition.service';
import { kcalText } from '../trends/estimate-text';
import { weekText, weekday } from './check-in-text';

const STATE_NAMES: Record<DayState, string> = { LOGGED: 'Logged', PARTLY_LOGGED: 'Partly logged', EMPTY: 'Empty' };

/** The first step: the seven days, of which a partly logged one is left out */
@Component({
  selector: 'app-week-step',
  template: `
    <h2 class="title-card">Your week</h2>
    <p class="lead">{{ week() }}. Mark a day as partly logged if food is missing. It is then left out.</p>
    <ul class="days surface-card">
      @for (day of days(); track day.date) {
        <li>
          <span class="mark" [class]="day.state" role="img" [attr.aria-label]="day.stateName">
            @if (day.state === 'LOGGED') {
              <ion-icon name="checkmark" aria-hidden="true"></ion-icon>
            }
          </span>
          <span class="text"><span class="name">{{ day.name }}</span>&ngsp;<span class="eaten">{{ day.eaten }}</span></span>
          @if (day.canMark) {
            <button
              type="button"
              class="partly"
              [attr.aria-pressed]="day.state === 'PARTLY_LOGGED'"
              [attr.aria-label]="day.name + ' partly logged'"
              [disabled]="!!marking()"
              (click)="mark.emit({ date: day.date, partlyLogged: day.state !== 'PARTLY_LOGGED' })"
            >
              <span>Partly logged</span>
            </button>
          }
        </li>
      }
    </ul>
    <p class="count" role="status"><span class="num">{{ checkIn().usableDays }}</span> of 7 days count</p>
  `,
  styles: `
    .lead {
      margin-top: 2px;
      font-size: var(--fs-note);
      line-height: calc(20 / 14);
    }

    .days {
      margin: 14px 0 0;
      padding: 0 8px 0 16px;
      list-style: none;
    }

    li {
      display: flex;
      align-items: center;
      gap: 12px;
      min-height: 58px;

      + li {
        border-top: 1px solid var(--line);
      }
    }

    .mark {
      display: grid;
      flex: none;
      place-items: center;
      box-sizing: border-box;
      width: 26px;
      height: 26px;
      border: 1.5px solid var(--mid);
      border-radius: 8px;
      color: var(--bg);
      font-size: 17px;

      &.LOGGED {
        border-color: var(--text);
        background: var(--text);
      }

      &.PARTLY_LOGGED {
        border-color: var(--text);
        background: linear-gradient(135deg, transparent 50%, var(--mid) 50%);
      }
    }

    .text {
      flex: 1;
      min-width: 0;
    }

    .name {
      display: block;
      font-size: var(--fs-body);
      font-weight: 500;
      line-height: calc(20 / 15);
    }

    .eaten {
      font-size: var(--fs-caption);
      line-height: calc(18 / 13);
      color: var(--text-2);
    }

    // Taller to touch than it looks
    .partly {
      min-height: var(--tap);
      padding: 0 4px;
      border: 0;
      background: none;
      cursor: pointer;

      span {
        display: block;
        padding: 6px 12px;
        border: 1px solid var(--chip-line);
        border-radius: 17px;
        color: var(--text-2);
        font: 500 var(--fs-caption) / calc(20 / 13) var(--font-ui);
        white-space: nowrap;
      }

      &[aria-pressed='true'] span {
        border-color: var(--text);
        background: var(--text);
        color: var(--bg);
      }
    }

    .count {
      margin: 14px 0 0;
      font-size: var(--fs-note);
      text-align: center;
      color: var(--text-2);

      .num {
        font-size: var(--fs-num-row);
        font-weight: 600;
        color: var(--text);
      }
    }
  `,
  standalone: true,
  imports: [IonicModule],
})
export class WeekStepComponent {
  readonly checkIn = input.required<CheckIn>();
  readonly intake = input.required<readonly IntakeDay[]>();
  /** The day whose mark is being saved */
  readonly marking = input<string | null>(null);
  readonly mark = output<{ date: string; partlyLogged: boolean }>();

  protected readonly week = computed(() => weekText(this.checkIn()));
  protected readonly days = computed(() =>
    this.checkIn().days.map(({ date, state }) => {
      const kcal = this.intake().find((day) => day.date === date)?.kcal ?? 0;
      return {
        date,
        state,
        stateName: STATE_NAMES[state],
        name: weekday(date),
        eaten: kcal > 0 ? `${kcalText(kcal)} kcal` : 'Nothing logged',
        // A mark on a day without food can still be taken off
        canMark: state !== 'EMPTY',
      };
    }),
  );

  constructor() {
    addIcons({ checkmark });
  }
}
