import { Component } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { LargeTitleComponent } from '../../shared/ui/large-title.component';
import { TabHeaderComponent } from '../../shared/ui/tab-header.component';

@Component({
  selector: 'app-library',
  template: `
    <app-tab-header title="Library" />

    <ion-content class="screen-tab" [fullscreen]="true">
      <app-large-title title="Library" />
      <p class="text-secondary">Your own foods and recipes will be here.</p>
    </ion-content>
  `,
  standalone: true,
  imports: [IonicModule, TabHeaderComponent, LargeTitleComponent],
})
export class LibraryPage {}
