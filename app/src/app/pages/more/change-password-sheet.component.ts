import { Component, ElementRef, effect, inject } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { fieldError, isPasswordTooLong, isPasswordValid, passwordHint } from '../../core/account-form';
import { AuthService, SessionChangedError } from '../../core/auth.service';
import { emailCodeError } from '../../core/email-code';
import { wrongTriesError } from '../../core/wrong-tries';
import { focusField } from '../../shared/focus-field';
import { BottomSheetComponent } from '../../shared/ui/bottom-sheet.component';

/**
 * Sheet that changes the password itself, so a wrong current password keeps
 * it open with an error; confirms with true once the API accepts.
 */
@Component({
  selector: 'app-change-password-sheet',
  templateUrl: './change-password-sheet.component.html',
  styles: `
    .password-fields {
      display: flex;
      flex-direction: column;
      gap: 18px;
    }

    // As close to the field as on the account screens
    .password-rule,
    .field-error {
      margin: -10px 0 0;
    }
  `,
  standalone: true,
  imports: [IonicModule, FormsModule, BottomSheetComponent],
})
export class ChangePasswordSheetComponent {
  private authService = inject(AuthService);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly passwordHint = passwordHint;
  readonly email = this.authService.currentUser()?.email ?? '';

  currentPassword = '';
  newPassword = '';
  showCurrent = false;
  showNew = false;
  saving = false;
  error = '';

  constructor() {
    // Ionic would leave the sheet open over Login when the session ends
    const userId = this.authService.currentUser()?.id;
    effect(() => {
      if (this.authService.currentUser()?.id !== userId) this.close('cancel');
    });
  }

  get canSave(): boolean {
    return !!this.currentPassword && isPasswordValid(this.newPassword);
  }

  get passwordTooLong(): boolean {
    return isPasswordTooLong(this.newPassword);
  }

  save() {
    if (!this.canSave || this.saving) return;
    this.saving = true;
    this.error = '';
    // Closed now, the sheet couldn't say how the change ended
    this.allowClosing(false);
    this.authService.changePassword(this.currentPassword, this.newPassword).subscribe({
      next: () => this.close('confirm', true),
      error: (err: HttpErrorResponse | SessionChangedError) => {
        // The effect above has closed the sheet
        if (err instanceof SessionChangedError) return;
        this.saving = false;
        this.allowClosing(true);
        this.error = this.errorFor(err);
        // Saving took it away; the field is inert until the page has updated
        setTimeout(() => this.focusCurrentPassword());
      },
    });
  }

  private focusCurrentPassword() {
    void focusField(this.host.nativeElement.querySelector<HTMLIonInputElement>('ion-input[name="currentPassword"]'));
  }

  private errorFor(err: HttpErrorResponse): string {
    if (err.status === 403 && err.error?.code === 'WRONG_PASSWORD') {
      const n: number = err.error.attemptsLeft;
      return `Your current password is incorrect. ${n} ${n === 1 ? 'try' : 'tries'} left.`;
    }
    if (err.status === 0) return emailCodeError(err);
    return wrongTriesError(err) ?? fieldError(err) ?? 'Something went wrong. Please try again.';
  }

  // Not named modal: Ionic sets a property of that name itself
  private get ionModal(): HTMLIonModalElement | null {
    return this.host.nativeElement.closest('ion-modal');
  }

  private allowClosing(allowed: boolean) {
    if (this.ionModal) this.ionModal.canDismiss = allowed;
  }

  private close(role: 'confirm' | 'cancel', data?: true) {
    this.allowClosing(true);
    void this.ionModal?.dismiss(data, role);
  }
}
