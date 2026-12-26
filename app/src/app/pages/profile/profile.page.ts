import { Component, OnInit, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonicModule, ToastController } from '@ionic/angular';
import { AuthService } from '../../core/auth.service';
import { BodyDataService } from '../../core/body-data.service';
import { ThemeService } from '../../core/theme.service';
import { FoodDataCreditComponent } from '../../shared/food-data-credit.component';
import { BottomSheetService } from '../../shared/ui/bottom-sheet.service';
import { FullModalService } from '../../shared/ui/full-modal.service';
import { LargeTitleComponent } from '../../shared/ui/large-title.component';
import { TabHeaderComponent } from '../../shared/ui/tab-header.component';
import { ACTIVITY_LEVELS, SEXES } from '../setup/body-data-form';
import { BodyDataModalComponent } from './body-data-modal.component';
import { ChangePasswordSheetComponent } from './change-password-sheet.component';

@Component({
  selector: 'app-profile',
  templateUrl: './profile.page.html',
  styleUrls: ['./profile.page.scss'],
  standalone: true,
  imports: [IonicModule, RouterLink, TabHeaderComponent, LargeTitleComponent, FoodDataCreditComponent],
})
export class ProfilePage implements OnInit {
  private authService = inject(AuthService);
  private bottomSheet = inject(BottomSheetService);
  private fullModal = inject(FullModalService);
  private toastController = inject(ToastController);
  readonly theme = inject(ThemeService);
  readonly user = this.authService.currentUser;
  protected readonly bodyData = inject(BodyDataService);
  protected readonly bodyDataRows = computed(() => {
    const data = this.bodyData.bodyData();
    return (
      data && [
        { label: 'Sex', value: labelOf(SEXES, data.sex) },
        { label: 'Year of birth', value: data.yearOfBirth },
        { label: 'Height', value: `${data.heightCm} cm` },
        { label: 'Activity level', value: labelOf(ACTIVITY_LEVELS, data.activityLevel) },
      ]
    );
  });

  ngOnInit() {
    this.authService.loadUser();
  }

  /** The modal saves the change itself, and the rows follow */
  protected changeBodyData() {
    void this.fullModal.open(BodyDataModalComponent, { label: 'Body data' });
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

const labelOf = (options: { value: string; label: string }[], value: string) =>
  options.find((option) => option.value === value)?.label;
