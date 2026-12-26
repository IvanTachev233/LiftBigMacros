import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { GoalsService } from '../../core/goals.service';
import { localDay } from '../../core/local-date';
import { NutrientTarget, NutrientTargetValue, NutrientTargetsService } from '../../core/nutrient-targets.service';
import { FOOD_VALUES, FOOD_VALUE_GROUPS, FoodValue, NutrientName, isNutrient } from '../../core/nutrients';
import { Values } from '../../core/nutrition';
import { saveError } from '../../core/save-error';
import { BottomSheetService } from '../../shared/ui/bottom-sheet.service';
import { LoadStateComponent } from '../../shared/ui/load-state.component';
import { NoticeService } from '../../shared/ui/notice.service';
import { OverflowMenuService } from '../../shared/ui/overflow-menu.service';
import { TargetSheetComponent } from '../nutrition/target-sheet.component';
import { KIND_NAMES, targetText } from '../nutrition/value-target';

/** The target of every value of a food: the goal's, or the nutrient's own with a switch */
@Component({
  selector: 'app-nutrition-targets',
  template: `
    <ion-header class="screen-header ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-back-button defaultHref="/more" text="" aria-label="Back"></ion-back-button>
        </ion-buttons>
        <ion-title role="heading" aria-level="1">Nutrition targets</ion-title>
      </ion-toolbar>
    </ion-header>

    <ion-content class="screen-pushed">
      <p class="intro text-secondary">
        Tap a nutrient to change its target. Turn it off to see the amount only.
      </p>
      <app-load-state [error]="error()" [loading]="!groups().length" what="your targets" (retry)="load()" />
      @for (group of groups(); track group.name) {
        <h2 class="heading-section">{{ group.name }}</h2>
        <div class="settings-group">
          @for (row of group.rows; track row.value.name) {
            @if (row.own; as own) {
              <div class="target">
                <button type="button" class="setting-row" [attr.data-nutrient]="own.nutrient" (click)="edit(row.value, own)">
                  <span class="setting-label">
                    <span class="name">{{ row.value.label }}</span>&ngsp;
                    <span class="amount">
                      {{ kindNames[own.kind] }}
                      @if (own.amount) {
                        <span class="num">{{ targetText(own.amount) }}</span> {{ row.value.unit }}
                      }
                    </span>
                  </span>
                </button>
                <ion-toggle
                  class="switch"
                  [attr.aria-label]="'Target for ' + row.value.label"
                  [checked]="own.kind !== 'NONE'"
                  (ionChange)="flip(row.value, own, $any($event).target)"
                ></ion-toggle>
              </div>
            } @else {
              <a class="setting-row by-goal" routerLink="/plan">
                <span class="setting-label">
                  <span class="name">{{ row.value.label }}</span>&ngsp;
                  <span class="amount">
                    @if (row.goal) {
                      <span class="num">{{ targetText(row.goal) }}</span> {{ row.value.unit }}, set by your goal
                    } @else {
                      Set by your goal in Plan
                    }
                  </span>
                </span>
                <ion-icon class="chevron" name="chevron-forward" aria-hidden="true"></ion-icon>
              </a>
            }
          }
        </div>
      }
      @if (groups().length) {
        <ion-button class="reset btn-text muted" expand="block" fill="clear" (click)="resetAll()">
          Reset all targets
        </ion-button>
      }
    </ion-content>
  `,
  styles: `
    .intro {
      margin: 0;
    }

    .heading-section {
      margin: 20px 0 10px;
    }

    .setting-row {
      min-height: 64px;
    }

    .target {
      display: flex;
      align-items: center;

      .setting-row {
        flex: 1;
        min-width: 0;
      }
    }

    .target + .target,
    .setting-row + .setting-row {
      border-top: 1px solid var(--line);
    }

    ion-toggle {
      flex: none;
      padding: 18px 14px;
    }

    .setting-label > span {
      display: block;
    }

    .name {
      font-weight: 500;
    }

    .amount {
      font-size: var(--fs-caption);
      line-height: calc(20 / 13);
      color: var(--text-2);

      .num {
        font-size: var(--fs-num-inline);
        font-weight: 600;
      }
    }

    .reset {
      margin-top: 20px;
    }
  `,
  standalone: true,
  imports: [IonicModule, RouterLink, LoadStateComponent],
})
export class NutritionTargetsPage {
  private targets = inject(NutrientTargetsService);
  private goals = inject(GoalsService);
  private bottomSheet = inject(BottomSheetService);
  private menu = inject(OverflowMenuService);
  private notices = inject(NoticeService);

  protected readonly kindNames = KIND_NAMES;
  protected readonly targetText = targetText;
  protected readonly error = this.targets.error;

  /** What was turned off here, to come back when it is turned on again */
  private turnedOff = new Map<NutrientName, NutrientTargetValue>();

  protected readonly groups = computed(() => {
    if (!this.targets.all()) return [];
    const byGoal = this.goals.on(localDay())?.targets;
    return FOOD_VALUE_GROUPS.map((name) => ({
      name,
      rows: FOOD_VALUES.filter(({ group }) => group === name).map((value) => ({
        value,
        own: isNutrient(value.name) ? this.targets.of(value.name) : undefined,
        goal: byGoal?.[value.name as keyof Values],
      })),
    }));
  });

  constructor() {
    this.load();
  }

  protected load() {
    this.targets.refresh();
    // The rows of the goal say where it is set when it can't be loaded
    this.goals.load(localDay()).subscribe({ error: () => undefined });
  }

  protected edit(value: FoodValue, target: NutrientTarget) {
    return this.bottomSheet.open(TargetSheetComponent, { label: `${value.label} target`, props: { value, target } });
  }

  protected async flip(value: FoodValue, target: NutrientTarget, toggle: HTMLIonToggleElement) {
    const on = target.kind !== 'NONE';
    // Also sent when it is put back
    if (toggle.checked === on) return;
    if (on) {
      this.turnedOff.set(target.nutrient, target);
      this.save(target.nutrient, { kind: 'NONE', amount: null }, toggle);
      return;
    }
    const last = this.turnedOff.get(target.nutrient) ?? target.default;
    if (last.kind !== 'NONE') {
      this.save(target.nutrient, last, toggle);
      return;
    }
    // Nothing to turn on before there is an amount
    const { role } = await this.edit(value, { ...target, kind: 'MIN' });
    if (role !== 'confirm') toggle.checked = false;
  }

  private save(nutrient: NutrientName, target: NutrientTargetValue, toggle: HTMLIonToggleElement) {
    this.notices.clear();
    this.targets.save(nutrient, target).subscribe({
      error: (err: HttpErrorResponse) => {
        toggle.checked = !toggle.checked;
        void this.notices.error(saveError(err));
      },
    });
  }

  /** (wording: draft — Ivan to confirm) */
  protected async resetAll() {
    this.notices.clear();
    const reset = { id: 'reset', text: 'Reset all targets', destructive: true };
    if ((await this.menu.open([reset], 'Every nutrient gets its default target again.')) !== 'reset') return;
    this.turnedOff.clear();
    this.targets.resetAll().subscribe({
      error: (err: HttpErrorResponse) => void this.notices.error(saveError(err)),
    });
  }
}
