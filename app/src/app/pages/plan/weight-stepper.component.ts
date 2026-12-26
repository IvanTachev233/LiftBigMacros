import { Component, DestroyRef, inject, model } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline, removeOutline } from 'ionicons/icons';
import { typedNumber } from '../../core/typed-number';
import { weightText } from '../trends/weight-text';
import { stepped } from './goal-form';

// How a held button repeats: after a while in whole kilograms, and quicker
const HOLD_AFTER_MS = 450;
const REPEAT_MS = 130;
const FAST_REPEAT_MS = 70;
const FAST_AFTER = 10;

/** A target weight between a − and a + of half a kilogram, which go on while they are held */
@Component({
  selector: 'app-weight-stepper',
  template: `
    <button
      type="button"
      class="less"
      aria-label="Lower the target by half a kilogram"
      (pointerdown)="hold($event, -1)"
      (click)="click($event, -1)"
    >
      <ion-icon name="remove-outline" aria-hidden="true"></ion-icon>
    </button>
    <ion-input
      class="input-field num centred"
      name="target"
      aria-label="Target weight in kilograms"
      type="text"
      inputmode="decimal"
      autocomplete="off"
      aria-describedby="target-note"
      [value]="value()"
      (ionInput)="value.set($any($event).detail.value ?? '')"
      (ionBlur)="tidy()"
    >
      <span slot="end" class="field-side" aria-hidden="true">kg</span>
    </ion-input>
    <button
      type="button"
      class="more"
      aria-label="Raise the target by half a kilogram"
      (pointerdown)="hold($event, 1)"
      (click)="click($event, 1)"
    >
      <ion-icon name="add-outline" aria-hidden="true"></ion-icon>
    </button>
  `,
  styles: `
    :host {
      display: flex;
      gap: 10px;
    }

    button {
      display: grid;
      flex: none;
      place-items: center;
      width: 56px;
      height: 56px;
      padding: 0;
      border: 1px solid var(--field-line);
      border-radius: var(--radius-md);
      background: var(--surface-2);
      color: var(--text);
      font-size: 24px;
      cursor: pointer;
      // A held finger repeats the step, and selects or opens nothing
      touch-action: manipulation;
      user-select: none;
      -webkit-touch-callout: none;

      &:active {
        background: var(--track);
      }
    }

    ion-input {
      flex: 1;
      font-size: var(--fs-num-medium);
      text-align: center;
    }
  `,
  standalone: true,
  imports: [IonicModule],
})
export class WeightStepperComponent {
  /** The text of the field */
  readonly value = model.required<string>();

  private stopHolding = () => undefined as void;

  constructor() {
    addIcons({ addOutline, removeOutline });
    inject(DestroyRef).onDestroy(() => this.stopHolding());
  }

  /** "70" becomes "70.0" */
  protected tidy() {
    const kg = typedNumber(this.value(), { places: 1, min: 0, max: 1000 });
    if (typeof kg === 'number') this.value.set(weightText(kg));
  }

  private step(direction: 1 | -1, by = 0.5) {
    this.value.set(stepped(this.value(), direction, by));
  }

  /** From a keyboard or a screen reader; a finger or a mouse has already stepped */
  protected click(event: MouseEvent, direction: 1 | -1) {
    if (event.detail === 0) this.step(direction);
  }

  protected hold(event: PointerEvent, direction: 1 | -1) {
    if (event.button) return;
    this.stopHolding();
    this.step(direction);
    let steps = 0;
    const repeat = () => {
      const fast = ++steps > FAST_AFTER;
      this.step(direction, fast ? 1 : 0.5);
      timer = setTimeout(repeat, fast ? FAST_REPEAT_MS : REPEAT_MS);
    };
    let timer = setTimeout(repeat, HOLD_AFTER_MS);
    const ends = ['pointerup', 'pointercancel', 'blur'];
    const stop = () => {
      clearTimeout(timer);
      ends.forEach((name) => window.removeEventListener(name, stop, true));
      this.stopHolding = () => undefined;
    };
    ends.forEach((name) => window.addEventListener(name, stop, true));
    this.stopHolding = stop;
  }
}
