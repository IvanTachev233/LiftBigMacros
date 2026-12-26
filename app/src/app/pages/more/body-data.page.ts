import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, effect, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonRouterOutlet, IonicModule, NavController } from '@ionic/angular';
import { AuthService } from '../../core/auth.service';
import { BodyDataService } from '../../core/body-data.service';
import { saveError } from '../../core/save-error';
import { LoadStateComponent } from '../../shared/ui/load-state.component';
import { BodyDataFieldsComponent } from '../setup/body-data-fields.component';

/** Changes what the starting estimate is worked out from */
@Component({
  selector: 'app-body-data',
  template: `
    <ion-header class="screen-header ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-back-button defaultHref="/more" text="" aria-label="Back"></ion-back-button>
        </ion-buttons>
        <ion-title role="heading" aria-level="1">Body data</ion-title>
      </ion-toolbar>
    </ion-header>

    <ion-content class="screen-pushed">
      @if (bodyData.bodyData(); as saved) {
        <p class="changes-past text-secondary">A change also changes your past estimates, the early ones most.</p>
        <form [attr.inert]="saving() ? '' : null" (ngSubmit)="save()">
          <app-body-data-fields [bodyData]="saved" />
          <!-- For Enter: the button is outside the form -->
          <button type="submit" hidden></button>
        </form>
      } @else {
        <app-load-state [error]="bodyData.error()" [loading]="true" what="your body data" (retry)="bodyData.check()" />
      }
    </ion-content>

    @if (bodyData.bodyData()) {
      <ion-footer class="action-bar stacked ion-no-border">
        @if (failed()) {
          <p class="save-error field-error" role="alert">{{ failed() }}</p>
        }
        <ion-button class="btn-primary save" expand="block" [disabled]="saving() || !valid()" (click)="save()">
          @if (saving()) {
            <ion-spinner name="crescent" slot="start"></ion-spinner>
          }
          Save
        </ion-button>
      </ion-footer>
    }
  `,
  styles: `
    .changes-past {
      margin: 0 0 16px;
    }
  `,
  standalone: true,
  imports: [IonicModule, FormsModule, LoadStateComponent, BodyDataFieldsComponent],
})
export class BodyDataPage {
  protected readonly bodyData = inject(BodyDataService);
  private navController = inject(NavController);
  private outlet = inject(IonRouterOutlet, { optional: true });
  private fields = viewChild(BodyDataFieldsComponent);

  protected readonly valid = computed(() => !!this.fields()?.valid());
  protected readonly saving = signal(false);
  protected readonly failed = signal('');

  constructor() {
    const user = inject(AuthService).currentUser;
    const openedBy = user()?.id;
    effect(() => {
      const id = user()?.id;
      // Signing out opens Login itself
      if (id && id !== openedBy) void this.navController.navigateRoot('/dashboard');
    });
  }

  protected save() {
    if (this.saving()) return;
    const data = this.fields()?.read();
    if (!data) return;
    this.saving.set(true);
    this.failed.set('');
    this.bodyData.save(data).subscribe({
      next: () => {
        if (this.outlet?.canGoBack()) void this.outlet.pop();
        else void this.navController.navigateBack('/more');
      },
      error: (err: HttpErrorResponse) => {
        this.saving.set(false);
        this.failed.set(saveError(err));
      },
    });
  }
}
