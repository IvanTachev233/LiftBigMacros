import { Component, computed, inject } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { ExpenditureService } from '../../core/expenditure.service';
import { WeighInsService } from '../../core/weigh-ins.service';
import { LargeTitleComponent } from '../../shared/ui/large-title.component';
import { TabHeaderComponent } from '../../shared/ui/tab-header.component';
import { EnergyBalanceCardComponent } from './energy-balance-card.component';
import { ExpenditureCardComponent } from './expenditure-card.component';
import { WeighInActionsService } from './weigh-in-actions.service';
import { WeightCardComponent } from './weight-card.component';

/** A card for each chart. (wording: draft — Ivan to confirm) */
@Component({
  selector: 'app-trends',
  template: `
    <app-tab-header title="Trends" />

    <ion-content class="screen-tab" [fullscreen]="true">
      <app-large-title title="Trends">
        <ion-button slot="end" class="add-weigh-in btn-text" fill="clear" (click)="actions.add()">Add weigh-in</ion-button>
      </app-large-title>

      @if (error()) {
        <div class="load-error" role="alert">
          <p class="text-secondary">{{ error() }}</p>
          <ion-button class="btn-secondary" (click)="load()">Try again</ion-button>
        </div>
      }
      @if (loading()) {
        <ion-spinner class="block mx-auto mt-10" aria-label="Loading your trends"></ion-spinner>
      } @else {
        <div class="cards">
          @if (expenditure(); as expenditure) {
            <app-expenditure-card [expenditure]="expenditure" />
          }
          @if (trend(); as trend) {
            <app-weight-card [trend]="trend" />
          }
          @if (expenditure(); as expenditure) {
            <app-energy-balance-card [expenditure]="expenditure" />
          }
        </div>
      }
    </ion-content>
  `,
  styles: `
    // In a toolbar Ionic takes the toolbar's colour before the button's own. The
    // text ends at the edge of the page, its touch area beyond it
    ion-button.add-weigh-in.btn-text {
      --ion-toolbar-color: var(--accent-text);
      margin-inline-end: -16px;
    }

    .load-error {
      margin-bottom: 16px;
    }

    .cards {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
  `,
  standalone: true,
  imports: [IonicModule, TabHeaderComponent, LargeTitleComponent, ExpenditureCardComponent, WeightCardComponent, EnergyBalanceCardComponent],
})
export class TrendsPage {
  private weighIns = inject(WeighInsService);
  protected readonly actions = inject(WeighInActionsService);

  protected readonly trend = this.weighIns.trend;
  protected readonly expenditure = inject(ExpenditureService).expenditure;
  private expenditureError = inject(ExpenditureService).error;
  protected readonly error = computed(() => this.weighIns.error() || this.expenditureError());
  /** Until all are there, or the cards would move as they come in */
  protected readonly loading = computed(() => !this.error() && !(this.trend() && this.expenditure()));

  ionViewWillEnter() {
    this.load();
  }

  /** The expenditure is loaded with the weigh-ins */
  protected load() {
    this.weighIns.refresh();
  }
}
