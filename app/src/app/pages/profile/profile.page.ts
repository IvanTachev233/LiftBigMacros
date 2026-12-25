import { Component, OnInit, inject } from '@angular/core';
import { IonicModule, ToastController } from '@ionic/angular';
import { AuthService } from '../../core/auth.service';
import { ThemeService } from '../../core/theme.service';
import { BottomSheetService } from '../../shared/ui/bottom-sheet.service';
import { LargeTitleComponent } from '../../shared/ui/large-title.component';
import { TabHeaderComponent } from '../../shared/ui/tab-header.component';
import { ChangePasswordSheetComponent } from './change-password-sheet.component';

@Component({
  selector: 'app-profile',
  templateUrl: './profile.page.html',
  styleUrls: ['./profile.page.scss'],
  standalone: true,
  imports: [IonicModule, TabHeaderComponent, LargeTitleComponent],
})
export class ProfilePage implements OnInit {
  private authService = inject(AuthService);
  private bottomSheet = inject(BottomSheetService);
  private toastController = inject(ToastController);
  readonly theme = inject(ThemeService);
  readonly user = this.authService.currentUser;

  ngOnInit() {
    this.authService.loadUser();
  }

  /** The sheet changes the password itself and confirms once that is done */
  async changePassword() {
    const { role } = await this.bottomSheet.open(ChangePasswordSheetComponent, { label: 'Change password' });
    if (role !== 'confirm') return;
    const toast = await this.toastController.create({
      message: 'Password changed',
      duration: 2500,
      color: 'success',
    });
    await toast.present();
  }

  signOut() {
    this.authService.logout();
  }
}
