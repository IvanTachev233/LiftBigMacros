import { Component } from '@angular/core';

/** The credit that Open Food Facts' licence asks for, worded as in ADR 0003 */
@Component({
  selector: 'app-food-data-credit',
  template: `
    Contains data from
    <a href="https://world.openfoodfacts.org" target="_blank" rel="noopener">Open Food Facts</a>, available under the
    <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noopener">Open Database License</a>.
  `,
  styles: `
    :host {
      display: block;
    }

    a {
      color: var(--text);
    }
  `,
  standalone: true,
})
export class FoodDataCreditComponent {}
