import { Component, inject, signal } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { NATIVE_APP } from '../../core/native';
import { FoodDataCreditComponent } from '../../shared/food-data-credit.component';
import { externalLink } from '../../shared/ui/icons';

/** (wording of the credits: ADR 0003) */
@Component({
  selector: 'app-about',
  template: `
    <ion-header class="screen-header ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-back-button defaultHref="/more" text="" aria-label="Back"></ion-back-button>
        </ion-buttons>
        <ion-title role="heading" aria-level="1">About and credits</ion-title>
      </ion-toolbar>
    </ion-header>

    <ion-content class="screen-pushed">
      <div class="settings-group">
        <div class="setting-row app">
          <span class="setting-label">LiftBig Macros</span>&ngsp;
          @if (version()) {
            <span class="setting-value">Version {{ version() }}</span>
          }
        </div>
      </div>

      <h2 class="eyebrow">Credits</h2>
      <div class="settings-group food-data">
        <div class="setting-row stacked">
          <app-food-data-credit />
          <p>
            Its single entries are under the
            <a href="https://opendatacommons.org/licenses/dbcl/1-0/" target="_blank" rel="noopener"
              >Database Contents License</a
            >. The app's table of products is made from its export by the
            <a
              href="https://github.com/IvanTachev233/LiftBigMacros/tree/main/api/src/products"
              target="_blank"
              rel="noopener"
              >public import tool</a
            >.
          </p>
        </div>
        <a class="setting-row" href="https://world.openfoodfacts.org" target="_blank" rel="noopener">
          <span class="setting-label">openfoodfacts.org</span>
          <ion-icon class="chevron" name="external-link" aria-hidden="true"></ion-icon>
        </a>
      </div>
    </ion-content>
  `,
  styles: `
    .eyebrow {
      margin: 24px 0 8px;
    }

    .stacked {
      gap: 10px;
      line-height: calc(22 / 15);
    }

    p {
      margin: 0;

      a {
        color: var(--text);
      }
    }
  `,
  standalone: true,
  imports: [IonicModule, FoodDataCreditComponent],
})
export class AboutPage {
  /** The installed app's; a browser has none */
  protected readonly version = signal('');

  constructor() {
    addIcons({ externalLink });
    void inject(NATIVE_APP)
      ?.getInfo()
      .then(({ version }) => this.version.set(version))
      .catch(() => undefined);
  }
}
