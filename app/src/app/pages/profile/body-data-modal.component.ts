import { Component, inject, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { BodyDataService } from '../../core/body-data.service';
import { LogSheet } from '../log/log-sheet';
import { BodyDataFieldsComponent } from '../setup/body-data-fields.component';

/** Changes the user's body data, over the whole screen: the fields don't fit a sheet on a small phone. (wording: draft — Ivan to confirm) */
@Component({
  selector: 'app-body-data-modal',
  template: `
    <ion-header class="screen-header ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-button class="cancel btn-text muted" fill="clear" [disabled]="saving()" (click)="close('cancel')">
            Cancel
          </ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>

    <ion-content class="screen-pushed">
      <h2 class="title-screen">Body data</h2>
      <p class="changes-past text-secondary">A change also changes your past estimates, the early ones most.</p>
      <form [attr.inert]="saving() ? '' : null" (ngSubmit)="submit()">
        <app-body-data-fields [bodyData]="saved" />
        <!-- For Enter: the button is outside the form -->
        <button type="submit" hidden></button>
      </form>
    </ion-content>

    <ion-footer class="action-bar stacked ion-no-border">
      @if (error()) {
        <p class="save-error field-error" role="alert">{{ error() }}</p>
      }
      <ion-button class="btn-primary" expand="block" [disabled]="saving()" (click)="submit()">
        @if (saving()) {
          <ion-spinner name="crescent" slot="start"></ion-spinner>
        }
        Save
      </ion-button>
    </ion-footer>
  `,
  styles: `
    .changes-past {
      margin: 8px 0 24px;
    }

    .save-error {
      margin: 0;
    }
  `,
  standalone: true,
  imports: [IonicModule, FormsModule, BodyDataFieldsComponent],
})
export class BodyDataModalComponent extends LogSheet {
  private bodyData = inject(BodyDataService);
  private fields = viewChild.required(BodyDataFieldsComponent);

  protected readonly saved = this.bodyData.bodyData();

  protected submit() {
    if (this.saving()) return;
    const data = this.fields().read();
    if (data) this.save(this.bodyData.save(data));
  }
}
