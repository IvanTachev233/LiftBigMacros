import { NgTemplateOutlet } from '@angular/common';
import { Component, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronDown } from 'ionicons/icons';
import { FoodValue } from '../../core/nutrients';
import { TargetBarComponent } from '../../shared/ui/target-bar.component';
import { shown } from '../log/amount';

export interface NutrientRow {
  id: string;
  label: string;
  value: string;
  unit: string;
  /** Its target and share of it; null without one */
  of: { amount: number; target: number; shown: string; percent: string; max?: boolean } | null;
  colour: FoodValue['colour'];
  /** A food in it has no value */
  atLeast?: boolean;
  /** Below the bar, as "from 4 of 6 foods" */
  note?: string;
  /** Where a tap on it leads */
  link?: string;
}

export interface NutrientGroup {
  name: string;
  rows: NutrientRow[];
}

/** Whole from 100, one decimal below, two below 0.1. A little is never shown as nothing */
export function shownNutrient(value: number): string {
  if (value > 0 && value < 0.01) return '<0.01';
  return shown(value, value >= 100 ? 0 : value < 0.1 ? 2 : 1);
}

/**
 * Calories, macros and nutrients in the groups of the design, each against its
 * target when it has one. Those without a value are listed apart, as unknown is
 * not 0. (wording: draft — Ivan to confirm)
 */
@Component({
  selector: 'app-nutrient-rows',
  template: `
    @for (group of groups(); track group.name) {
      <section>
        <h2 class="heading-section">{{ group.name }}</h2>
        <ul class="rows">
          @for (row of group.rows; track row.id) {
            <li>
              @if (row.link) {
                <a class="nutrient" [routerLink]="row.link" [queryParams]="linkParams()">
                  <ng-container [ngTemplateOutlet]="inside" [ngTemplateOutletContext]="{ $implicit: row }" />
                </a>
              } @else {
                <div class="nutrient">
                  <ng-container [ngTemplateOutlet]="inside" [ngTemplateOutletContext]="{ $implicit: row }" />
                </div>
              }
            </li>
          }
        </ul>
      </section>
    }
    <ng-template #inside let-row>
      <span class="line">
        <span class="nutrient-name">{{ row.label }}</span>
        <span class="amount">
          {{ row.atLeast ? 'at least ' : '' }}<span class="num">{{ row.value }}</span>
          {{ row.of ? '/ ' + (row.of.max ? 'max ' : '') + row.of.shown + ' ' : '' }}{{ row.unit }}
        </span>
        <span class="share">
          @if (row.of) {
            <span class="num">{{ row.of.percent }}</span>
          } @else {
            No target
          }
        </span>
      </span>&ngsp;
      @if (row.of) {
        <app-target-bar
          [value]="row.of.amount"
          [target]="row.of.target"
          [colour]="row.colour"
          [max]="!!row.of.max"
        />
      }
      @if (row.note) {
        <span class="note text-secondary">{{ row.note }}</span>
      }
    </ng-template>
    @if (missing().length) {
      <div class="rows no-data">
        <button type="button" class="no-data-toggle" [attr.aria-expanded]="open()" (click)="open.set(!open())">
          No data for {{ missing().length }} {{ missing().length === 1 ? 'nutrient' : 'nutrients' }}
          <ion-icon name="chevron-down" aria-hidden="true"></ion-icon>
        </button>
        @if (open()) {
          <ul>
            @for (name of missing(); track name) {
              <li class="missing"><span>{{ name }}</span><span aria-hidden="true">–</span></li>
            }
          </ul>
        }
      </div>
    }
  `,
  styles: `
    .heading-section {
      margin: 26px 0 10px;
    }

    .rows {
      margin: 0;
      padding: 0;
      overflow: hidden;
      border: 1px solid var(--line);
      border-radius: var(--radius-card);
      background: var(--surface);
      list-style: none;

      > li + li {
        border-top: 1px solid var(--line);
      }
    }

    .nutrient {
      display: block;
      padding: 13px 16px 14px;
      color: var(--text);
      text-decoration: none;
    }

    a.nutrient:active {
      background: var(--surface-2);
    }

    .note {
      display: block;
      margin-top: 7px;
    }

    .line {
      display: flex;
      align-items: baseline;
      gap: 8px;
      font-size: var(--fs-caption);
      line-height: calc(22 / 13);
      color: var(--text-2);
    }

    .nutrient-name {
      flex: 1;
      min-width: 0;
      font-size: var(--fs-body);
      font-weight: 500;
      color: var(--text);
    }

    .amount,
    .share {
      white-space: nowrap;

      .num {
        font-size: var(--fs-num-row);
        font-weight: 600;
        color: var(--text);
      }
    }

    .share {
      min-width: 40px;
      text-align: end;

      .num {
        font-size: var(--fs-body);
      }
    }

    app-target-bar {
      --bar-height: 8px;
      margin-top: 9px;
    }

    .no-data {
      margin-top: 24px;

      ul {
        margin: 0;
        padding: 0;
        list-style: none;
      }
    }

    .no-data-toggle {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      min-height: 56px;
      padding: 0 16px;
      border: 0;
      background: none;
      color: var(--text);
      font: 500 var(--fs-body) / calc(20 / 15) var(--font-ui);
      text-align: start;
      cursor: pointer;

      &:focus-visible {
        outline-offset: -2px;
      }

      ion-icon {
        font-size: 18px;
        color: var(--text-2);
      }

      &[aria-expanded='true'] ion-icon {
        transform: rotate(180deg);
      }
    }

    .missing {
      display: flex;
      justify-content: space-between;
      padding: 11px 16px;
      border-top: 1px solid var(--line);
      color: var(--text-2);
    }
  `,
  standalone: true,
  imports: [IonicModule, NgTemplateOutlet, RouterLink, TargetBarComponent],
})
export class NutrientRowsComponent {
  readonly groups = input.required<NutrientGroup[]>();
  /** The names of those without a value */
  readonly missing = input<string[]>([]);
  readonly linkParams = input<Record<string, string>>({});

  protected readonly open = signal(false);

  constructor() {
    addIcons({ chevronDown });
  }
}
