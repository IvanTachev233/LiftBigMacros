import { Component, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { AuthService } from '../../core/auth.service';
import { account, dashboardTab, exportBox, importBox, info, planTab, ruler, sun } from '../../shared/ui/icons';
import { LargeTitleComponent } from '../../shared/ui/large-title.component';
import { TabHeaderComponent } from '../../shared/ui/tab-header.component';

interface Row {
  label: string;
  icon: string;
  link: string;
  /** For the page it opens */
  state?: Record<string, unknown>;
}

/** Each row opens a page of its own */
const GROUPS: { name: string; rows: Row[] }[] = [
  {
    name: 'General',
    rows: [
      { label: 'Account', icon: 'account', link: '/more/account' },
      { label: 'Body data', icon: 'ruler', link: '/more/body-data' },
      { label: 'Appearance', icon: 'sun', link: '/more/appearance' },
    ],
  },
  {
    name: 'Features',
    rows: [
      // Its cards are arranged on the Dashboard itself
      { label: 'Dashboard', icon: 'dashboard-tab', link: '/dashboard', state: { edit: true } },
      { label: 'Nutrition targets', icon: 'plan-tab', link: '/more/nutrition-targets' },
    ],
  },
  {
    name: 'Data',
    rows: [
      { label: 'Import', icon: 'import-box', link: '/more/import' },
      { label: 'Export', icon: 'export-box', link: '/more/export' },
    ],
  },
  { name: 'About', rows: [{ label: 'About and credits', icon: 'info', link: '/more/about' }] },
];

@Component({
  selector: 'app-more',
  templateUrl: './more.page.html',
  styleUrls: ['./more.page.scss'],
  standalone: true,
  imports: [IonicModule, RouterLink, TabHeaderComponent, LargeTitleComponent],
})
export class MorePage implements OnInit {
  private authService = inject(AuthService);
  protected readonly user = this.authService.currentUser;
  protected readonly groups = GROUPS;

  constructor() {
    addIcons({ account, dashboardTab, exportBox, importBox, info, planTab, ruler, sun });
  }

  ngOnInit() {
    this.authService.loadUser();
  }
}
