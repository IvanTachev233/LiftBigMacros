import { Component } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { LargeTitleComponent } from '../../shared/ui/large-title.component';
import { TabHeaderComponent } from '../../shared/ui/tab-header.component';

@Component({
  selector: 'app-trends',
  template: `
    <app-tab-header title="Trends" />

    <ion-content class="screen-tab" [fullscreen]="true">
      <app-large-title title="Trends" />
      <p class="text-secondary">Your weight and energy expenditure over time will be here.</p>
    </ion-content>
  `,
  standalone: true,
  imports: [IonicModule, TabHeaderComponent, LargeTitleComponent],
})
export class TrendsPage {}
