import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { IonicModule, ToastController } from '@ionic/angular';
import { AuthService } from '../../core/auth.service';
import { Countdown, RESEND_COOLDOWN_SECONDS, emailCodeError, retryAfter, waitLabel } from '../../core/email-code';
import { PendingEmail } from '../../core/pending-email';
import { wrongTriesError } from '../../core/wrong-tries';
import { CODE_LENGTH, CodeFieldComponent } from '../../shared/ui/code-field.component';

// Check your email: the code mailed on registering (or on a login before the
// email was confirmed) signs in
@Component({
  selector: 'app-verify-email',
  templateUrl: './verify-email.page.html',
  standalone: true,
  imports: [IonicModule, FormsModule, CodeFieldComponent],
})
export class VerifyEmailPage implements OnInit, OnDestroy {
  private authService = inject(AuthService);
  private pendingEmail = inject(PendingEmail);
  private router = inject(Router);
  private toastController = inject(ToastController);

  readonly email = this.pendingEmail.get() ?? '';
  readonly code = signal('');
  readonly cooldown = new Countdown();
  readonly waitLabel = waitLabel;

  busy = false;
  error = '';
  notice = '';

  ngOnInit() {
    if (!this.email) {
      // Logging in mails a new code and comes back here (draft — Ivan to confirm)
      this.router.navigate(['/login'], { replaceUrl: true });
      return;
    }
    // Every way here has just sent a code (or hit the limit)
    this.cooldown.start(RESEND_COOLDOWN_SECONDS);
  }

  // Every way back ends here (a reload doesn't, and keeps the address)
  ngOnDestroy() {
    this.pendingEmail.clear();
    this.cooldown.stop();
  }

  verify() {
    if (this.code().length !== CODE_LENGTH || this.busy) return;
    this.start();
    this.authService.verifyEmail(this.email, this.code()).subscribe({
      next: async () => {
        await this.authService.openDashboard();
        const toast = await this.toastController.create({
          message: 'Welcome to LiftBig Macros!',
          duration: 3000,
          color: 'success',
          position: 'top',
        });
        await toast.present();
      },
      error: (err: HttpErrorResponse) => {
        this.busy = false;
        this.error = wrongTriesError(err) ?? emailCodeError(err);
      },
    });
  }

  resend() {
    if (this.cooldown.remaining() > 0 || this.busy) return;
    this.start();
    this.authService.resendVerification(this.email).subscribe({
      next: () => {
        this.busy = false;
        this.notice = `We sent a new code to ${this.email}.`;
        this.cooldown.start(RESEND_COOLDOWN_SECONDS);
      },
      error: (err: HttpErrorResponse) => {
        this.busy = false;
        const wrongTries = wrongTriesError(err);
        this.error = wrongTries ?? emailCodeError(err);
        // Only the limit on asking for codes; the one on wrong codes can last
        // hours, and its message says so (draft — Ivan to confirm)
        if (err.status === 429 && !wrongTries) this.cooldown.start(retryAfter(err));
      },
    });
  }

  /** Replaces the URL, so Ionic drops this page and the next address gets a new one */
  useDifferentEmail() {
    this.router.navigate(['/register'], { replaceUrl: true });
  }

  private start() {
    this.busy = true;
    this.error = '';
    this.notice = '';
  }
}
