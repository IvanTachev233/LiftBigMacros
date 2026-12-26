import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { IonicModule, NavController, ToastController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { AuthService } from '../../core/auth.service';
import { exportBox } from '../../shared/ui/icons';

/** Deletes the account once its address is typed (Ivan's design, 2026-12-26) */
@Component({
  selector: 'app-delete-account',
  template: `
    <ion-header class="screen-header ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-back-button defaultHref="/more/account" text="" aria-label="Back"></ion-back-button>
        </ion-buttons>
        <ion-title role="heading" aria-level="1">Delete account</ion-title>
      </ion-toolbar>
    </ion-header>

    <ion-content class="screen-pushed" [attr.inert]="deleting() ? '' : null">
      <h2 class="warning">This deletes your account and everything in it.</h2>
      <p class="consequence">
        Your log, weigh-ins, foods, recipes and goals are gone for good. This can't be undone.
      </p>
      <div class="settings-group">
        <a class="setting-row" routerLink="/more/export">
          <ion-icon name="export-box" aria-hidden="true"></ion-icon>
          <span class="setting-label">Export your data first</span>
          <ion-icon class="chevron" name="chevron-forward" aria-hidden="true"></ion-icon>
        </a>
      </div>
      <ion-input
        class="input-field"
        label="Type your email to confirm"
        labelPlacement="stacked"
        name="email"
        type="email"
        inputmode="email"
        autocomplete="off"
        autocapitalize="off"
        [placeholder]="user()?.email ?? ''"
        [(ngModel)]="typed"
      ></ion-input>
    </ion-content>

    <ion-footer class="action-bar stacked ion-no-border">
      @if (error()) {
        <p class="field-error" role="alert">{{ error() }}</p>
      }
      <ion-button
        class="btn-secondary danger delete"
        expand="block"
        [disabled]="!confirmed || deleting()"
        (click)="delete()"
      >
        @if (deleting()) {
          <ion-spinner name="crescent" slot="start"></ion-spinner>
        }
        Delete account
      </ion-button>
      <ion-button class="btn-secondary keep" expand="block" [disabled]="deleting()" (click)="keep()">
        Keep account
      </ion-button>
    </ion-footer>
  `,
  styles: `
    .warning {
      margin: 4px 0 0;
      font-size: var(--fs-heading);
      font-weight: 600;
      line-height: calc(24 / 17);
    }

    .consequence {
      margin: 8px 0 20px;
      line-height: calc(22 / 15);
      color: var(--text-2);
    }

    ion-input {
      margin-top: 24px;
    }
  `,
  standalone: true,
  imports: [IonicModule, FormsModule, RouterLink],
})
export class DeleteAccountPage {
  private authService = inject(AuthService);
  private navController = inject(NavController);
  private toastController = inject(ToastController);
  protected readonly user = this.authService.currentUser;
  protected typed = '';
  protected readonly deleting = signal(false);
  protected readonly error = signal('');

  constructor() {
    addIcons({ exportBox });
  }

  /** In capitals or with a space at an end it is still the same address, as when logging in */
  protected get confirmed(): boolean {
    const email = this.user()?.email;
    return !!email && this.typed.trim().toLowerCase() === email.toLowerCase();
  }

  protected delete() {
    if (!this.confirmed || this.deleting()) return;
    this.deleting.set(true);
    this.error.set('');
    this.authService.deleteAccount(this.typed.trim()).subscribe({
      next: () => void this.sayDeleted(),
      error: (err: HttpErrorResponse) => {
        this.deleting.set(false);
        // Without a connection the answer may have been lost on its way back
        this.error.set(
          err.status === 0
            ? 'Deleting needs a connection. Check your internet and try again.'
            : 'Something went wrong. Please try again.',
        );
      },
    });
  }

  protected keep() {
    void this.navController.navigateBack('/more/account');
  }

  // (wording: draft — Ivan to confirm)
  private async sayDeleted() {
    const toast = await this.toastController.create({ message: 'Account deleted', duration: 2500, color: 'success' });
    await toast.present();
  }
}
