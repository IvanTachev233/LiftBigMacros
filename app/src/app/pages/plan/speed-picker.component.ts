import { Component, computed, input } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { Basis, FAST_PERCENT } from '../../core/goal-rules';
import { GoalForm, SLIDER, SpeedField, speedText, typeSpeed } from './goal-form';
import { plainNumber } from './goal-text';

/** Where a speed is on the slider, from 0 to 1 */
const placeOf = (speed: number | null) =>
  Math.min(1, Math.max(0, ((speed ?? SLIDER.min) - SLIDER.min) / (SLIDER.max - SLIDER.min)));

/** One speed on a slider and in four fields, of which each moves the others. Writes to the form it is given */
@Component({
  selector: 'app-speed-picker',
  template: `
    <div class="head">
      <h2 class="heading-section">How fast?</h2>
      @if (mark().place !== null) {
        <span class="text-secondary">Mark at {{ mark().percent }}% a week</span>
      }
    </div>
    <div class="slider" [style.--at]="place()" [style.--mark]="mark().place">
      @if (mark().place !== null) {
        <span class="fast" aria-hidden="true"></span>
      }
      <input
        type="range"
        name="speed"
        aria-label="Speed in kilograms a week"
        [attr.aria-valuetext]="form().speed === null ? null : plain(form().speed!, 2) + ' kg a week'"
        [min]="slider.min"
        [max]="slider.max"
        [step]="slider.step"
        [value]="form().speed ?? slider.min"
        (input)="slide($any($event.target).value)"
      />
    </div>
    <div class="speeds">
      @for (row of rows; track row.name) {
        <span class="speed-name">{{ row.name }}</span>
        @for (field of row.fields; track field) {
          <ion-input
            class="input-field num narrow"
            [name]="field"
            [attr.name]="field"
            [attr.aria-label]="($first ? 'Kilograms ' : 'Percent of body weight ') + row.name.toLowerCase()"
            type="text"
            inputmode="decimal"
            autocomplete="off"
            aria-describedby="speed-note"
            [value]="text(field)"
            (ionInput)="type(field, $any($event).detail.value ?? '')"
            (ionBlur)="leave()"
          >
            <span slot="end" class="field-side" aria-hidden="true">{{ $first ? 'kg' : '%' }}</span>
          </ion-input>
        }
      }
    </div>
  `,
  styles: `
    .head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 10px;
      margin-top: 26px;
    }

    // The knob's middle goes from half its width to half its width before the end
    .slider {
      --knob: 22px;
      --reach: calc(100% - var(--knob));
      position: relative;
      height: 48px;

      .fast {
        position: absolute;
        top: 13px;
        right: 0;
        left: calc(var(--knob) / 2 + var(--mark) * var(--reach));
        height: 28px;
        border-left: 2px solid var(--text);
        background: repeating-linear-gradient(115deg, var(--mid) 0 1.5px, transparent 1.5px 6px) bottom / 100% 7px no-repeat;
      }

      input {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 48px;
        margin: 0;
        background: none;
        appearance: none;
        cursor: pointer;

        &::-webkit-slider-runnable-track {
          height: 8px;
          border-radius: 4px;
          background: linear-gradient(
            to right,
            var(--text) calc(var(--knob) / 2 + var(--at) * var(--reach)),
            var(--track) 0
          );
        }

        &::-webkit-slider-thumb {
          width: var(--knob);
          height: var(--knob);
          margin-top: -7px;
          border: 3px solid var(--bg);
          border-radius: 50%;
          background: var(--text);
          box-shadow: 0 0 0 1px var(--mid);
          appearance: none;
        }

        &:focus-visible {
          outline: 2px solid var(--text);
          outline-offset: -6px;
          border-radius: 8px;
        }
      }
    }

    .speeds {
      display: grid;
      grid-template-columns: 84px repeat(2, minmax(0, 1fr));
      align-items: center;
      gap: 8px 10px;
      margin-top: 4px;
    }

    .speed-name {
      font-size: var(--fs-note);
    }
  `,
  standalone: true,
  imports: [IonicModule],
})
export class SpeedPickerComponent {
  readonly form = input.required<GoalForm>();
  readonly basis = input.required<Basis>();
  readonly gaining = input.required<boolean>();

  protected readonly rows: { name: string; fields: SpeedField[] }[] = [
    { name: 'Per week', fields: ['kgAWeek', 'percentAWeek'] },
    { name: 'Per month', fields: ['kgAMonth', 'percentAMonth'] },
  ];
  protected readonly slider = SLIDER;
  protected readonly plain = plainNumber;

  /** The speed that is fast for this weight; without a place when the slider ends before it */
  protected readonly mark = computed(() => {
    const percent = this.gaining() ? FAST_PERCENT.GAIN : FAST_PERCENT.LOSE;
    const kg = (percent / 100) * this.basis().trendWeightKg;
    return { percent, place: kg < SLIDER.max ? placeOf(kg) : null };
  });

  protected place = () => placeOf(this.form().speed);
  protected text = (field: SpeedField) => speedText(this.form(), field, this.basis());

  protected type(field: SpeedField, text: string) {
    typeSpeed(this.form(), field, text, this.basis());
  }

  protected slide(value: string) {
    this.form().speed = Number(value);
    this.form().typing = null;
  }

  /** What was typed gives way to the chosen speed, unless it was refused */
  protected leave() {
    if (this.form().speed !== null) this.form().typing = null;
  }
}
