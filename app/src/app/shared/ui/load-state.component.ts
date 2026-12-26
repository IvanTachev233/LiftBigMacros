import { Component, input, output } from '@angular/core';
import { IonicModule } from '@ionic/angular';

/** What stands on a page until its data is there: why it couldn't be loaded, with a button, or that it is loading */
@Component({
  selector: 'app-load-state',
  template: `
    @if (error()) {
      <div class="load-error" role="alert">
        <p class="text-secondary">{{ error() }}</p>
        <ion-button class="try-again btn-secondary" (click)="retry.emit()">Try again</ion-button>
      </div>
    } @else if (loading()) {
      <ion-spinner class="block mx-auto mt-10" [attr.aria-label]="'Loading ' + what()"></ion-spinner>
    }
  `,
  styles: `
    .load-error {
      margin-bottom: 16px;
    }
  `,
  standalone: true,
  imports: [IonicModule],
})
export class LoadStateComponent {
  readonly error = input.required<string>();
  readonly loading = input.required<boolean>();
  /** "your expenditure" */
  readonly what = input.required<string>();
  readonly retry = output<void>();
}
