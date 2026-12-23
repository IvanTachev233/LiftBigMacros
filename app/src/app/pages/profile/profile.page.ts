import { Component, OnInit, inject } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { AuthService } from '../../core/auth.service';
import { ThemeService } from '../../core/theme.service';
import { LargeTitleComponent } from '../../shared/ui/large-title.component';
import { TabHeaderComponent } from '../../shared/ui/tab-header.component';

@Component({
  selector: 'app-profile',
  templateUrl: './profile.page.html',
  styleUrls: ['./profile.page.scss'],
  standalone: true,
  imports: [IonicModule, TabHeaderComponent, LargeTitleComponent],
})
export class ProfilePage implements OnInit {
  private authService = inject(AuthService);
  readonly theme = inject(ThemeService);
  readonly user = this.authService.currentUser;

  ngOnInit() {
    this.authService.loadUser();
  }

  signOut() {
    this.authService.logout();
  }
}
