import { Component, booleanAttribute, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForward } from 'ionicons/icons';
import { CardChartComponent } from './card-chart.component';
import { CardView, figureText } from './card-view';

/** A card of the Dashboard: what it shows, a small chart and its figure. While editing, projected buttons take the figure's place */
@Component({
  selector: 'app-dash-card',
  template: `
    <h3 class="card-title">{{ title() }}</h3>
    <p class="period">{{ view()?.period ?? '' }}&nbsp;</p>
    @if (view(); as view) {
      <app-card-chart aria-hidden="true" [view]="view" />
      @if (!editing()) {
        <div class="foot" [class.empty]="view.hint">
          @if (view.hint) {
            <p><span class="no-data">No data yet</span>&ngsp;<span class="hint">{{ view.hint }}</span></p>
          } @else {
            <p class="figure">
              @if (view.before) {
                <span class="before">{{ view.before }}</span>&ngsp;
              }
              <span class="num">{{ view.figure }}</span> {{ view.unit }}
            </p>
          }
          <ion-icon name="chevron-forward" aria-hidden="true"></ion-icon>
        </div>
        <a class="open" [routerLink]="view.link" [attr.aria-label]="label()"></a>
      }
    }
    <ng-content />
  `,
  styleUrls: ['./dash-card.component.scss'],
  standalone: true,
  imports: [IonicModule, RouterLink, CardChartComponent],
  host: { '[class.editing]': 'editing()' },
})
export class DashCardComponent {
  readonly title = input.required<string>();
  /** Null until it is loaded */
  readonly view = input.required<CardView | null>();
  readonly editing = input(false, { transform: booleanAttribute });

  protected readonly label = computed(() => {
    const view = this.view();
    return view && `${view.title}, ${view.period}: ${figureText(view)}`;
  });

  constructor() {
    addIcons({ chevronForward });
  }
}
