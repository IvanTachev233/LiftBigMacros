import { Component, inject } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { ConnectionService } from '../../core/connection.service';

@Component({
  selector: 'app-tabs',
  templateUrl: './tabs.page.html',
  styleUrls: ['./tabs.scss'],
  standalone: true,
  imports: [IonicModule],
})
export class TabsPage {
  protected readonly offline = inject(ConnectionService).offline;
}
