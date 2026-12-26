import { Component, inject } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { ConnectionService } from '../../core/connection.service';
import { dashboardTab, libraryTab, logTab, moreTab, planTab } from '../../shared/ui/icons';

@Component({
  selector: 'app-tabs',
  templateUrl: './tabs.page.html',
  styleUrls: ['./tabs.scss'],
  standalone: true,
  imports: [IonicModule],
})
export class TabsPage {
  protected readonly offline = inject(ConnectionService).offline;

  constructor() {
    addIcons({ dashboardTab, logTab, libraryTab, planTab, moreTab });
  }
}
