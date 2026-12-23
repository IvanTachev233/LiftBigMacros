import { Component } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { LargeTitleComponent } from '../../shared/ui/large-title.component';
import { TabHeaderComponent } from '../../shared/ui/tab-header.component';

@Component({
  selector: 'app-log',
  template: `
    <app-tab-header title="Log" />

    <ion-content class="screen-tab" [fullscreen]="true">
      <app-large-title title="Log" />
      <p class="text-secondary">What you eat each day will be here.</p>
    </ion-content>
  `,
  standalone: true,
  imports: [IonicModule, TabHeaderComponent, LargeTitleComponent],
})
export class LogPage {}
