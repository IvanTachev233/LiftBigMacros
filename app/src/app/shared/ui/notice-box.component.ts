import { Component, input } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { alertCircleOutline } from 'ionicons/icons';

/** Something to know before going on, in a box with an icon */
@Component({
  selector: 'app-notice-box',
  template: `
    <ion-icon name="alert-circle-outline" aria-hidden="true"></ion-icon>
    <div>
      @for (line of lines(); track line) {
        <p>{{ line }}</p>
      }
    </div>
  `,
  styles: `
    :host {
      display: flex;
      gap: 10px;
      margin-top: 12px;
      padding: 11px 14px;
      border: 1px solid var(--mid);
      border-radius: var(--radius-md);
      background: var(--surface-2);
    }

    ion-icon {
      flex: none;
      font-size: 20px;
    }

    p {
      margin: 0;
      font-size: var(--fs-note);
      line-height: calc(19 / 14);

      + p {
        margin-top: 8px;
      }
    }
  `,
  standalone: true,
  imports: [IonicModule],
})
export class NoticeBoxComponent {
  readonly lines = input.required<readonly string[]>();

  constructor() {
    addIcons({ alertCircleOutline });
  }
}
