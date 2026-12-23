import { Component, inject } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { accountError, isEmail, isPasswordTooLong, isPasswordValid } from '../../core/account-form';
import { AuthService } from '../../core/auth.service';
import { PendingEmail } from '../../core/pending-email';

const EMPTY_FORM = { email: '', password: '', confirmPassword: '' };

// Create account: email and password twice (one show toggle); then Check your email
@Component({
  selector: 'app-register',
  templateUrl: './register.page.html',
  standalone: true,
  imports: [IonicModule, FormsModule, RouterModule],
})
export class RegisterPage {
  private authService = inject(AuthService);
  private pendingEmail = inject(PendingEmail);
  private router = inject(Router);

  form = { ...EMPTY_FORM };
  showPassword = false;
  submitting = false;
  error = '';

  get formValid(): boolean {
    const { email, password, confirmPassword } = this.form;
    return isEmail(email) && isPasswordValid(password) && password === confirmPassword;
  }

  /** What is wrong with the passwords, once there is something to say */
  get passwordProblem(): string {
    const { password, confirmPassword } = this.form;
    if (isPasswordTooLong(password)) return 'That password is too long. Use a shorter one.';
    return confirmPassword && password !== confirmPassword ? 'Passwords do not match.' : '';
  }

  register() {
    if (!this.formValid || this.submitting) return;
    this.submitting = true;
    this.error = '';
    this.authService.register(this.form.email.trim(), this.form.password).subscribe({
      next: ({ email }) => {
        this.submitting = false;
        // Ionic keeps this page behind the next one
        this.form = { ...EMPTY_FORM };
        this.showPassword = false;
        this.pendingEmail.set(email);
        this.router.navigate(['/verify-email']);
      },
      error: (err: HttpErrorResponse) => {
        this.submitting = false;
        this.error = accountError(err);
      },
    });
  }
}
