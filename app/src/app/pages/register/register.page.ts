import { Component, DestroyRef, inject } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { Subscription } from 'rxjs';
import { accountError, isEmail, isPasswordTooLong, isPasswordValid, passwordHint } from '../../core/account-form';
import { AuthService } from '../../core/auth.service';
import { PendingEmail } from '../../core/pending-email';
import { RegistrationService } from '../../core/registration.service';

const EMPTY_FORM = { email: '', password: '', confirmPassword: '' };

// Create account: email and password twice; then Check your
// email. While registration is closed the page says so instead
@Component({
  selector: 'app-register',
  templateUrl: './register.page.html',
  styles: '.registration-spinner { align-self: center; margin-top: 32px; }',
  standalone: true,
  imports: [IonicModule, FormsModule, RouterModule],
})
export class RegisterPage {
  private authService = inject(AuthService);
  private pendingEmail = inject(PendingEmail);
  private router = inject(Router);
  private registration = inject(RegistrationService);

  readonly passwordHint = passwordHint;

  state: 'asking' | 'open' | 'closed' = 'asking';
  private question?: Subscription;

  form = { ...EMPTY_FORM };
  showPassword = false;
  showConfirm = false;
  submitting = false;
  error = '';

  constructor() {
    inject(DestroyRef).onDestroy(() => this.question?.unsubscribe());
  }

  /** Asks again on every visit: Ionic can keep the page, and the switch can change */
  ionViewWillEnter() {
    this.question?.unsubscribe();
    this.state = 'asking';
    this.question = this.registration.isOpen().subscribe({
      next: (open) => (open ? (this.state = 'open') : this.close()),
      // The API still decides when the form is sent, and its answer explains
      error: () => (this.state = 'open'),
    });
  }

  // Not on WillLeave: a swipe back that is let go sends that one too, and the
  // page would stay without an answer
  ionViewDidLeave() {
    this.question?.unsubscribe();
  }

  /** Shows that registration is closed, and drops what was typed */
  private close() {
    this.question?.unsubscribe();
    this.state = 'closed';
    this.clearForm();
    this.error = '';
  }

  private clearForm() {
    this.form = { ...EMPTY_FORM };
    this.showPassword = false;
    this.showConfirm = false;
  }

  get formValid(): boolean {
    const { email, password, confirmPassword } = this.form;
    return isEmail(email) && isPasswordValid(password) && password === confirmPassword;
  }

  /** What is wrong with the passwords, once there is something to say */
  get passwordProblem(): string {
    const { password, confirmPassword } = this.form;
    if (isPasswordTooLong(password)) return 'That password is too long. Use a shorter one.';
    return confirmPassword && password !== confirmPassword ? 'The passwords are not the same.' : '';
  }

  register() {
    if (!this.formValid || this.submitting) return;
    this.submitting = true;
    this.error = '';
    this.authService.register(this.form.email.trim(), this.form.password).subscribe({
      next: ({ email }) => {
        this.submitting = false;
        // Ionic keeps this page behind the next one
        this.clearForm();
        this.pendingEmail.set(email);
        this.router.navigate(['/verify-email']);
      },
      error: (err: HttpErrorResponse) => {
        this.submitting = false;
        // Closed since the page asked
        if (err.status === 403 && err.error?.code === 'REGISTRATION_CLOSED') {
          this.close();
          return;
        }
        this.error = accountError(err);
      },
    });
  }
}
