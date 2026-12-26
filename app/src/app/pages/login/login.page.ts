import { Component, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { accountError } from '../../core/account-form';
import { AuthService } from '../../core/auth.service';
import { PendingEmail } from '../../core/pending-email';
import { TokenStore } from '../../core/token-store';
import { wrongTriesError } from '../../core/wrong-tries';

// Log in: wordmark, email and password (with a show toggle and "Forgot
// password?"), link to Register. ?passwordReset=1 adds the reset message; the
// email then comes in the navigation's state, as the server logs URLs
@Component({
  selector: 'app-login',
  templateUrl: './login.page.html',
  styleUrls: ['./login.page.scss'],
  standalone: true,
  imports: [IonicModule, FormsModule, RouterModule],
})
export class LoginPage {
  private authService = inject(AuthService);
  private pendingEmail = inject(PendingEmail);
  private router = inject(Router);
  /** Why someone who didn't sign out is here */
  protected readonly storageUnreadable = inject(TokenStore).unreadable;

  email = '';
  password = '';
  showPassword = false;
  submitting = false;
  error = '';
  // The error is the lock after wrong passwords, which a password reset ends
  locked = false;
  notice = '';

  constructor() {
    // A subscription, as the Ionic outlet may reuse this page with new params
    inject(ActivatedRoute)
      .queryParamMap.pipe(takeUntilDestroyed())
      .subscribe((params) => {
        this.notice = '';
        if (!params.get('passwordReset')) return;
        this.notice = 'Password reset. Log in with your new password.';
        this.email = this.router.currentNavigation()?.extras.state?.['email'] ?? this.email;
        this.password = '';
        this.error = '';
      });
  }

  login() {
    const email = this.email.trim();
    if (!email || !this.password || this.submitting) return;
    this.submitting = true;
    this.error = '';
    this.authService.login(email, this.password).subscribe({
      next: () => this.authService.openDashboard(),
      error: (err: HttpErrorResponse) => {
        this.submitting = false;
        // Right password, email not confirmed yet: a new code was mailed
        if (err.status === 403 && err.error?.code === 'EMAIL_NOT_VERIFIED') {
          // Ionic keeps this page behind the next one
          this.password = '';
          this.pendingEmail.set(err.error.email);
          this.router.navigate(['/verify-email']);
          return;
        }
        const lockedError = wrongTriesError(err);
        this.locked = lockedError !== null;
        this.error = lockedError ?? accountError(err);
      },
    });
  }
}
