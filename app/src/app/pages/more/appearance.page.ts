import { Component, inject } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { ThemeService, ThemeSetting } from '../../core/theme.service';

const THEMES: { value: ThemeSetting; label: string }[] = [
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
  { value: 'system', label: 'System' },
];

@Component({
  selector: 'app-appearance',
  template: `
    <ion-header class="screen-header ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-back-button defaultHref="/more" text="" aria-label="Back"></ion-back-button>
        </ion-buttons>
        <ion-title role="heading" aria-level="1">Appearance</ion-title>
      </ion-toolbar>
    </ion-header>

    <ion-content class="screen-pushed">
      <div class="themes" role="radiogroup" aria-label="Theme">
        @for (option of themes; track option.value) {
          <label class="choice" [class.chosen]="theme.setting() === option.value">
            <input
              class="visually-hidden"
              type="radio"
              name="theme"
              [value]="option.value"
              [checked]="theme.setting() === option.value"
              (change)="theme.set(option.value)"
            />
            <span class="preview" aria-hidden="true">
              @for (look of option.value === 'system' ? ['dark', 'light'] : [option.value]; track look) {
                <span class="look" [class]="look">
                  <span class="title"></span><span class="card"></span><span class="main-button"></span>
                </span>
              }
            </span>
            <span class="name"><span class="ring"></span>{{ option.label }}</span>
          </label>
        }
      </div>
      <p class="text-secondary">System follows the setting on your phone.</p>
    </ion-content>
  `,
  styles: `
    .themes {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
      margin-top: 8px;
    }

    .choice {
      position: relative;
      padding: 8px 8px 12px;
      cursor: pointer;

      &:focus-within:has(:focus-visible) {
        outline: 2px solid var(--text);
        outline-offset: 2px;
      }
    }

    .preview {
      position: relative;
      display: block;
      height: 132px;
      border-radius: 12px;
      overflow: hidden;
    }

    // Pictures of the two themes, whichever is on: the colours of tokens.scss
    .look {
      --look-bg: #0c0d0f;
      --look-card: #1e2125;
      --look-line: #2f343a;
      --look-text: #f3f3f1;
      position: absolute;
      inset: 0;
      box-sizing: border-box;
      padding: 12px 10px;
      border: 1px solid var(--look-line);
      border-radius: 12px;
      background: var(--look-bg);

      &.light {
        --look-bg: #f6f5f2;
        --look-card: #ffffff;
        --look-line: #d8d5ce;
        --look-text: #141518;
      }

      // Half of each, for System
      & + & {
        clip-path: polygon(100% 0, 100% 100%, 0 100%);
      }

      span {
        display: block;
      }
    }

    .title {
      width: 46%;
      height: 8px;
      border-radius: 4px;
      background: var(--look-text);
    }

    .card {
      box-sizing: border-box;
      height: 42px;
      margin-top: 12px;
      border: 1px solid var(--look-line);
      border-radius: 8px;
      background: var(--look-card);
    }

    .main-button {
      height: 14px;
      margin-top: 10px;
      border-radius: 6px;
      background: #ff6a3d;
    }

    .name {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 7px;
      margin-top: 12px;
      font-size: var(--fs-body);
      font-weight: 500;
      line-height: calc(20 / 15);
    }

    .ring {
      width: 18px;
      height: 18px;
      margin: 0;
      background-size: 100% 100%;
    }

    .chosen .ring {
      background: radial-gradient(var(--text) 4px, transparent 4.5px);
    }

    p {
      margin: 16px 0 0;
    }
  `,
  standalone: true,
  imports: [IonicModule],
})
export class AppearancePage {
  protected readonly theme = inject(ThemeService);
  protected readonly themes = THEMES;
}
