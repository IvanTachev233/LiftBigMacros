import { Component, computed, input, output } from '@angular/core';

/** "3 foods added 640 kcal", with Undo for the last one. Always on the page, so that a screen reader reads it out */
@Component({
  selector: 'app-added-bar',
  template: `
    <div role="status">
      @if (count()) {
        <div class="added-bar">
          <span class="added-text">
            {{ text() }} <span class="num">{{ kcal() }}</span>&ngsp;<span class="text-secondary">kcal</span>
          </span>
          <button type="button" class="undo-add" (click)="undo.emit()">Undo</button>
        </div>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }

    .added-bar {
      display: flex;
      align-items: center;
      margin: 0 var(--gutter) 12px;
      padding: 0 4px 0 16px;
      border: 1px solid var(--field-line);
      border-radius: var(--radius-md);
      background: var(--surface-2);
    }

    .added-text {
      flex: 1;
      min-width: 0;
      font-size: var(--fs-note);

      .num {
        margin-inline-start: 6px;
        font-size: var(--fs-body);
        font-weight: 600;
      }
    }

    .undo-add {
      min-height: var(--tap);
      padding: 0 12px;
      border: 0;
      background: none;
      color: var(--text);
      font: 600 var(--fs-note) / calc(20 / 14) var(--font-ui);
      cursor: pointer;
    }
  `,
  standalone: true,
})
export class AddedBarComponent {
  readonly count = input.required<number>();
  readonly kcal = input.required<string>();
  readonly undo = output<void>();

  protected readonly text = computed(() => `${this.count()} ${this.count() === 1 ? 'food' : 'foods'} added`);
}
