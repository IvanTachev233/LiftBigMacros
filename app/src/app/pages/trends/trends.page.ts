import { Component, computed, inject } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { ExpenditureService } from '../../core/expenditure.service';
import { WeighInsService } from '../../core/weigh-ins.service';
import { EnergyBalanceCardComponent } from './energy-balance-card.component';
import { ExpenditureCardComponent } from './expenditure-card.component';
import { WeighInActionsService } from './weigh-in-actions.service';
import { WeightCardComponent } from './weight-card.component';

/** A card for each chart. Opens from More until Dashboard has the cards (ADR 0009). (wording: draft — Ivan to confirm) */
@Component({
  selector: 'app-trends',
  template: `
    <ion-header class="screen-header ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-back-button defaultHref="/more" text="" aria-label="Back"></ion-back-button>
        </ion-buttons>
        <ion-title role="heading" aria-level="1">Trends</ion-title>
        <ion-buttons slot="end">
          <ion-button class="add-weigh-in btn-text" fill="clear" aria-label="Add weigh-in" (click)="actions.add()">
            Add
          </ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>

    <ion-content class="screen-pushed">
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
  imports: [IonicModule, ExpenditureCardComponent, WeightCardComponent, EnergyBalanceCardComponent],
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
