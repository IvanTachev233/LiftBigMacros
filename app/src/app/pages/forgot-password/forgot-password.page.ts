import { Component, OnDestroy, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { fieldError, isEmail, isPasswordTooLong, isPasswordValid, passwordHint } from '../../core/account-form';
import { AuthService } from '../../core/auth.service';
import { Countdown, RESEND_COOLDOWN_SECONDS, emailCodeError, retryAfter, waitLabel } from '../../core/email-code';
import { wrongTriesError } from '../../core/wrong-tries';
import { CODE_LENGTH, CodeFieldComponent } from '../../shared/ui/code-field.component';

// Reset password: the email gets a mailed code, then the code and a new
// password set it; Login follows. Login and this page pass the email on in the
// navigation's state, as the server logs URLs
@Component({
  selector: 'app-forgot-password',
  templateUrl: './forgot-password.page.html',
  standalone: true,
  imports: [IonicModule, FormsModule, CodeFieldComponent],
})
export class ForgotPasswordPage implements OnDestroy {
  private authService = inject(AuthService);
  private router = inject(Router);

  readonly step = signal<'email' | 'reset'>('email');
  readonly code = signal('');
  readonly cooldown = new Countdown();
  readonly waitLabel = waitLabel;
  readonly passwordHint = passwordHint;

  email: string = this.router.currentNavigation()?.extras.state?.['email'] ?? '';
  // The address the code went to
  sentTo = '';
  newPassword = '';
  showPassword = false;
  busy = false;
  error = '';
  notice = '';

  get emailValid(): boolean {
    return isEmail(this.email);
  }

  get canReset(): boolean {
    return this.code().length === CODE_LENGTH && isPasswordValid(this.newPassword);
  }

  get passwordTooLong(): boolean {
    return isPasswordTooLong(this.newPassword);
  }

  ngOnDestroy() {
    this.cooldown.stop();
  }

  sendCode() {
    if (!this.emailValid || this.busy) return;
    const email = this.email.trim();
    this.busy = true;
    this.error = '';
    this.authService.forgotPassword(email).subscribe({
      next: () => {
        this.busy = false;
        this.sentTo = email;
        this.notice = '';
        this.step.set('reset');
        this.cooldown.start(RESEND_COOLDOWN_SECONDS);
      },
      error: (err: HttpErrorResponse) => {
        this.busy = false;
        this.error = fieldError(err) ?? emailCodeError(err);
      },
    });
  }

  reset() {
    if (!this.canReset || this.busy) return;
    this.busy = true;
    this.error = '';
    this.notice = '';
    this.authService.resetPassword(this.sentTo, this.code(), this.newPassword).subscribe({
      next: () => {
        this.busy = false;
        this.router.navigate(['/login'], {
          queryParams: { passwordReset: 1 },
          state: { email: this.sentTo },
          replaceUrl: true,
        });
      },
      error: (err: HttpErrorResponse) => {
        this.busy = false;
        this.error = wrongTriesError(err) ?? fieldError(err) ?? emailCodeError(err);
      },
    });
  }

  resend() {
    if (this.cooldown.remaining() > 0 || this.busy) return;
    this.busy = true;
    this.error = '';
    this.notice = '';
    this.authService.forgotPassword(this.sentTo).subscribe({
      next: () => {
        this.busy = false;
        // The API doesn't say when its limit drops the request, so this
        // promises nothing (wording: draft — Ivan to confirm)
        this.notice = `We've asked for another code for ${this.sentTo}. If none comes, try again later.`;
        this.cooldown.start(RESEND_COOLDOWN_SECONDS);
      },
      error: (err: HttpErrorResponse) => {
        this.busy = false;
        this.error = emailCodeError(err);
        // Not expected: this endpoint always answers 204
        if (err.status === 429) this.cooldown.start(retryAfter(err));
      },
    });
  }

  useDifferentEmail() {
    this.cooldown.stop();
    this.step.set('email');
    this.code.set('');
    this.newPassword = '';
    this.showPassword = false;
    this.error = '';
    this.notice = '';
  }
}
