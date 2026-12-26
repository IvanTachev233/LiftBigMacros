import { Component, computed, inject, input } from '@angular/core';
import { formatDate } from '@angular/common';
import { RouterLink } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { calendarOutline, checkmarkCircle, chevronForward, ellipseOutline } from 'ionicons/icons';
import { calendarCheck } from '../../shared/ui/icons';
import { weekShort } from '../check-in/check-in-text';
import { shownKcal } from '../log/amount';
import { addDays, daysBetween, mondayOf } from '../log/days';
import { LogOpenerService } from '../log/log-opener.service';
import { WeighInActionsService } from '../trends/weigh-in-actions.service';
import { weightText } from '../trends/weight-text';
import { CardData } from './card-view';

/** What there is to do today: the weigh-in, the food, and the check-in, or the days to the next one */
@Component({
  selector: 'app-today-card',
  template: `
    <section class="today" aria-label="Today">
      @if (weight(); as weight) {
        <button type="button" class="row weight" (click)="logWeight()">
          <ion-icon [class.done]="weight.done" [name]="weight.done ? 'checkmark-circle' : 'ellipse-outline'" aria-hidden="true"></ion-icon>
          <span class="text"><span class="name">{{ weight.name }}</span>&ngsp;<span class="note">{{ weight.note }}</span></span>
          <ion-icon class="chevron" name="chevron-forward" aria-hidden="true"></ion-icon>
        </button>
      }
      @if (food(); as food) {
        <button type="button" class="row food" (click)="logFood()">
          <ion-icon [class.done]="food.done" [name]="food.done ? 'checkmark-circle' : 'ellipse-outline'" aria-hidden="true"></ion-icon>
          <span class="text"><span class="name">{{ food.name }}</span>&ngsp;<span class="note">{{ food.note }}</span></span>
          <ion-icon class="chevron" name="chevron-forward" aria-hidden="true"></ion-icon>
        </button>
      }
      @if (data().checkIn; as waiting) {
        <div class="ready">
          <p class="row check-in">
            <ion-icon name="calendar-check" aria-hidden="true"></ion-icon>
            <span class="text"><span class="name">Check-in ready</span>&ngsp;<span class="note">Your week, {{ week(waiting) }}</span></span>
          </p>
          <ion-button class="btn-primary start-check-in" expand="block" routerLink="/check-in">Start check-in</ion-button>
        </div>
      } @else if (checkIn(); as next) {
        <p class="row check-in">
          <ion-icon name="calendar-outline" aria-hidden="true"></ion-icon>
          <span class="text"><span class="name">Next check-in</span>&ngsp;<span class="note">{{ next.day }}</span></span>&ngsp;
          <span class="with-unit"><span class="num">{{ next.days }}</span> {{ next.days === 1 ? 'day' : 'days' }} left</span>
        </p>
      } @else if (data().goals) {
        <a class="row check-in" routerLink="/plan">
          <ion-icon name="calendar-outline" aria-hidden="true"></ion-icon>
          <span class="text"><span class="name">Weekly check-in</span>&ngsp;<span class="note">Set a goal to start</span></span>
          <ion-icon class="chevron" name="chevron-forward" aria-hidden="true"></ion-icon>
        </a>
      }
    </section>
  `,
  styles: `
    .today {
      margin-top: 8px;
      overflow: hidden;
      border: 1px solid var(--line);
      border-radius: var(--radius-card);
      background: var(--surface);
    }

    .row {
      display: flex;
      align-items: center;
      gap: 12px;
      box-sizing: border-box;
      width: 100%;
      min-height: 60px;
      margin: 0;
      padding: 9px 12px 9px 16px;
      border: 0;
      background: none;
      color: var(--text);
      font: 400 var(--fs-body) / calc(20 / 15) var(--font-ui);
      text-align: start;
      text-decoration: none;

      + .row {
        border-top: 1px solid var(--line);
      }

      &:is(a, button):active {
        background: var(--surface-2);
      }
    }

    .ready {
      padding-bottom: 16px;
      border-top: 1px solid var(--line);

      ion-button {
        margin: 2px 16px 0;
      }
    }

    ion-icon {
      flex: none;
      font-size: 26px;
      color: var(--text-2);
    }

    .check-in ion-icon,
    .done {
      color: var(--text);
    }

    .row .chevron {
      font-size: 17px;
      color: var(--text-2);
    }

    .text {
      flex: 1;
    }

    .name {
      display: block;
      font-weight: 600;
    }

    .note {
      font-size: var(--fs-caption);
      line-height: calc(18 / 13);
      color: var(--text-2);
    }

    .num {
      font-size: var(--fs-num-card);
    }
  `,
  standalone: true,
  imports: [IonicModule, RouterLink],
})
export class TodayCardComponent {
  private weighInActions = inject(WeighInActionsService);
  private logOpener = inject(LogOpenerService);

  readonly data = input.required<CardData>();

  protected readonly week = weekShort;
  private weighIn = computed(() => this.data().weighIns?.find(({ date }) => date === this.data().today));

  protected readonly weight = computed(() => {
    if (!this.data().weighIns) return null;
    const weighIn = this.weighIn();
    return weighIn
      ? { done: true, name: 'Weight logged', note: `${weightText(weighIn.weightKg)} kg today` }
      : { done: false, name: 'Log weight', note: 'Not logged today' };
  });

  protected readonly food = computed(() => {
    const { nutrition, goal } = this.data();
    if (!nutrition) return null;
    if (!nutrition.foods) return { done: false, name: 'Log food', note: 'Nothing logged today' };
    const kcal = shownKcal(nutrition.values.kcal?.amount ?? 0);
    const target = goal?.targets?.kcal;
    return { done: true, name: 'Food logged', note: `${kcal} ${target ? `of ${shownKcal(target)} ` : ''}kcal` };
  });

  /** A week ends on Sunday, so its check-in comes on the Monday after. Null without a goal, which has none */
  protected readonly checkIn = computed(() => {
    const { goals, today } = this.data();
    if (!goals?.length) return null;
    const monday = addDays(mondayOf(today), 7);
    return { days: daysBetween(today, monday), day: formatDate(`${monday}T00:00`, 'EEEE d MMMM', 'en-US') };
  });

  constructor() {
    addIcons({ calendarCheck, calendarOutline, checkmarkCircle, chevronForward, ellipseOutline });
  }

  protected logWeight() {
    const weighIn = this.weighIn();
    void (weighIn ? this.weighInActions.edit(weighIn) : this.weighInActions.add());
  }

  protected logFood() {
    this.logOpener.open({ addFood: !this.food()?.done });
  }
}
