import { Component, inject } from '@angular/core';
import { NavController, Platform } from '@ionic/angular';
import { NATIVE_APP } from './core/native';

// Above Ionic's own page navigation (0), which it replaces; below its open
// sheets and menus (100 and 99), which close first
const BACK_BUTTON_PRIORITY = 1;

@Component({
  selector: 'app-root',
  template: '<ion-app><ion-router-outlet></ion-router-outlet></ion-app>',
  standalone: false,
})
export class AppComponent {
  constructor() {
    const app = inject(NATIVE_APP);
    const navController = inject(NavController);
    if (!app) return;
    // Android's back button: a page back, and from a page with none before it
    // out of the app, which stays open in the background (draft — Ivan to
    // confirm). Ionic alone does nothing there.
    inject(Platform).backButton.subscribeWithPriority(BACK_BUTTON_PRIORITY, async () => {
      if (!(await navController.pop())) await app.minimizeApp();
    });
  }
}
