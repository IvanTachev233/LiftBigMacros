import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { AccountDataService } from '../../core/account-data.service';
import { loadError } from '../../core/save-error';
import { exportBox } from '../../shared/ui/icons';

/** Gives the user all their data as one file (Ivan's design, 2026-12-26) */
@Component({
  selector: 'app-export',
  template: `
    <ion-header class="screen-header ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-back-button defaultHref="/more" text="" aria-label="Back"></ion-back-button>
        </ion-buttons>
        <ion-title role="heading" aria-level="1">Export</ion-title>
      </ion-toolbar>
    </ion-header>

    <ion-content class="screen-pushed">
      <div class="empty-state intro">
        <ion-icon name="export-box" aria-hidden="true"></ion-icon>
        <h2>Take your data with you</h2>
        <p>One file with your log, weigh-ins, foods, recipes and goals.</p>
      </div>
    </ion-content>

    <ion-footer class="action-bar stacked ion-no-border">
      @if (error()) {
        <p class="field-error" role="alert">{{ error() }}</p>
      }
      <ion-button class="btn-primary" expand="block" [disabled]="exporting()" (click)="export()">
        @if (exporting()) {
          <ion-spinner name="crescent" slot="start"></ion-spinner>
        }
        Export data
      </ion-button>
    </ion-footer>
  `,
  styles: `
    .intro ion-icon {
      font-size: 52px;
    }
  `,
  standalone: true,
  imports: [IonicModule],
})
export class ExportPage {
  private accountData = inject(AccountDataService);
  protected readonly exporting = signal(false);
  protected readonly error = signal('');

  constructor() {
    addIcons({ exportBox });
  }

  protected async export() {
    if (this.exporting()) return;
    this.exporting.set(true);
    this.error.set('');
    try {
      await this.accountData.export();
    } catch (err) {
      // (wording: draft — Ivan to confirm)
      this.error.set(
        err instanceof HttpErrorResponse ? loadError(err) : "The file couldn't be saved. Please try again.",
      );
    } finally {
      this.exporting.set(false);
    }
  }
}
