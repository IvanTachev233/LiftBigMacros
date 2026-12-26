import { Component, input } from '@angular/core';

export interface DetailRow {
  name: string;
  /** Below the name */
  note?: string;
  value: string;
  unit?: string;
}

/** A card of figures below a chart, under its heading */
@Component({
  selector: 'app-detail-rows',
  template: `
    <h2 class="heading-section">{{ heading() }}</h2>
    <div class="rows list-divided">
      @for (row of rows(); track row.name) {
        <div class="detail-row">
          <span class="row-name">
            {{ row.name }}
            @if (row.note) {
              <span class="text-secondary">{{ row.note }}</span>
            }
          </span>&ngsp;
          <span class="with-unit"><span class="num">{{ row.value }}</span> {{ row.unit }}</span>
        </div>
      }
    </div>
  `,
  styles: `
    .heading-section {
      margin: 26px 0 10px;
    }

    .rows {
      padding: 0 16px;
      border: 1px solid var(--line);
      border-radius: var(--radius-card);
      background: var(--surface);
    }

    .detail-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      box-sizing: border-box;
      min-height: 54px;
      padding: 8px 0;
    }

    .with-unit {
      flex: none;
    }

    .row-name {
      font-size: var(--fs-body);
      line-height: calc(20 / 15);

      .text-secondary {
        display: block;
      }
    }

    .num {
      font-size: var(--fs-num-row);
    }
  `,
  standalone: true,
})
export class DetailRowsComponent {
  readonly heading = input.required<string>();
  readonly rows = input.required<DetailRow[]>();
}
