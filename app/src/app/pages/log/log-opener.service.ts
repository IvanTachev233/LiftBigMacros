import { Injectable, inject } from '@angular/core';
import { NavController } from '@ionic/angular';

/** Opens the Log tab on today from another one, with Add food when it is asked for */
@Injectable({ providedIn: 'root' })
export class LogOpenerService {
  private navController = inject(NavController);
  private asked: { addFood: boolean } | null = null;

  open(asked: { addFood: boolean }) {
    this.asked = asked;
    void this.navController.navigateRoot('/log', { animated: false });
  }

  /** What Log was opened for, once; null when it was opened as always */
  take() {
    const { asked } = this;
    this.asked = null;
    return asked;
  }
}
