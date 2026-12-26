import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonicModule, ToastController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { AuthService } from '../../core/auth.service';
import { BottomSheetService } from '../../shared/ui/bottom-sheet.service';
import { envelope, lock, signOut, trash } from '../../shared/ui/icons';
import { ChangePasswordSheetComponent } from './change-password-sheet.component';

@Component({
  selector: 'app-account',
  template: `
    <ion-header class="screen-header ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-back-button defaultHref="/more" text="" aria-label="Back"></ion-back-button>
        </ion-buttons>
        <ion-title role="heading" aria-level="1">Account</ion-title>
      </ion-toolbar>
    </ion-header>

    <ion-content class="screen-pushed">
      <div class="settings-group">
        <div class="setting-row">
          <ion-icon name="envelope" aria-hidden="true"></ion-icon>
          <span class="setting-label">Email</span>&ngsp;
          <span class="setting-value email">{{ user()?.email }}</span>
        </div>
        <button type="button" class="setting-row change-password" (click)="changePassword()">
          <ion-icon name="lock" aria-hidden="true"></ion-icon>
          <span class="setting-label">Change password</span>
          <ion-icon class="chevron" name="chevron-forward" aria-hidden="true"></ion-icon>
        </button>
        <button type="button" class="setting-row sign-out" (click)="signOut()">
          <ion-icon name="sign-out" aria-hidden="true"></ion-icon>
          <span class="setting-label">Sign out</span>
        </button>
      </div>
      <div class="settings-group danger-group">
        <a class="setting-row danger" routerLink="/more/delete-account">
          <ion-icon name="trash" aria-hidden="true"></ion-icon>
          <span class="setting-label">Delete account</span>
          <ion-icon class="chevron" name="chevron-forward" aria-hidden="true"></ion-icon>
        </a>
      </div>
    </ion-content>
  `,
  styles: `
    // An address takes the room it needs, over more lines if it must
    .setting-label:has(+ .email) {
      flex: none;
    }

    .email {
      flex: 1;
      min-width: 0;
    }

    .danger-group {
      margin-top: 24px;
    }
  `,
  standalone: true,
  imports: [IonicModule, RouterLink],
})
export class AccountPage {
  private authService = inject(AuthService);
  private bottomSheet = inject(BottomSheetService);
  private toastController = inject(ToastController);
  protected readonly user = this.authService.currentUser;

  constructor() {
    addIcons({ envelope, lock, signOut, trash });
  }

  /** The sheet changes the password itself and confirms once that is done */
  protected async changePassword() {
    const { role } = await this.bottomSheet.open(ChangePasswordSheetComponent, { label: 'Change password' });
    if (role !== 'confirm') return;
    const toast = await this.toastController.create({ message: 'Password changed', duration: 2500, color: 'success' });
    await toast.present();
  }

  protected signOut() {
    this.authService.logout();
  }
}
