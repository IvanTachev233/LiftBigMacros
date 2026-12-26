import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, effect, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonicModule, NavController } from '@ionic/angular';
import { AuthService } from '../../core/auth.service';
import { BodyDataService } from '../../core/body-data.service';
import { saveError } from '../../core/save-error';
import { BodyDataFieldsComponent } from './body-data-fields.component';

/** Asks a user who has no body data for it, before anything else in the app (ADR 0006) */
@Component({
  selector: 'app-setup',
  templateUrl: './setup.page.html',
  styles: `
    .disclaimer {
      margin: 8px 0 24px;
    }

    ion-footer .field-error {
      margin: 0;
    }
  `,
  standalone: true,
  imports: [IonicModule, FormsModule, BodyDataFieldsComponent],
})
export class SetupPage {
  private authService = inject(AuthService);
  private bodyData = inject(BodyDataService);
  private navController = inject(NavController);
  private fields = viewChild(BodyDataFieldsComponent);

  private userId = computed(() => this.authService.currentUser()?.id);
  private openedBy = this.userId();
  /** Whether what is on the page is the signed-in user's */
  protected readonly sameUser = computed(() => this.userId() === this.openedBy);

  protected readonly valid = computed(() => !!this.fields()?.valid());
  protected readonly saving = signal(false);
  protected readonly error = signal('');

  constructor() {
    // Someone else signed in, in another tab. Signing out opens Login itself
    effect(() => {
      if (this.userId() && !this.sameUser()) void this.navController.navigateRoot('/dashboard');
    });
  }

  protected save() {
    if (this.saving()) return;
    const data = this.fields()?.read();
    if (!data) return;
    this.saving.set(true);
    this.error.set('');
    this.bodyData.save(data).subscribe({
      next: () => void this.authService.openDashboard(),
      error: (err: HttpErrorResponse) => {
        this.saving.set(false);
        this.error.set(saveError(err));
      },
    });
  }

  protected signOut() {
    this.authService.logout();
  }
}
