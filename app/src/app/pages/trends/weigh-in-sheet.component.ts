import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { map } from 'rxjs';
import { localDay } from '../../core/local-date';
import { Refusal, typedNumber } from '../../core/typed-number';
import { WeighIn, WeighInsService } from '../../core/weigh-ins.service';
import { BottomSheetComponent } from '../../shared/ui/bottom-sheet.component';
import { FIRST_DATE, fullDate } from '../log/days';
import { LogSheet } from '../log/log-sheet';
import { weightText } from './weight-text';

// The API's limits of a weigh-in, from its weigh-in.dto.ts
const WEIGHT = { places: 1, min: 20, max: 400 };

/** (wording: draft — Ivan to confirm) */
const REASONS: Record<Refusal, string> = {
  empty: '',
  'not-a-number': 'Enter a number.',
  'too-many-decimals': 'Use at most 1 decimal place.',
  'below-min': `Enter ${WEIGHT.min} to ${WEIGHT.max} kg.`,
  'above-max': `Enter ${WEIGHT.min} to ${WEIGHT.max} kg.`,
};

/** What the sheet confirms with */
export interface SavedWeighIn {
  saved: WeighIn;
  /** What the day had before; undefined when that isn't known */
  replaced: WeighIn | null | undefined;
}

/**
 * Saves a weigh-in for a day that can be chosen, or changes the weight of the
 * given one; that one it can also close with as 'delete', for the opener to do.
 */
@Component({
  selector: 'app-weigh-in-sheet',
  templateUrl: './weigh-in-sheet.component.html',
  styles: `
    form {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    // As high without a text, so the sheet stays as it is while a day is chosen
    .replaces {
      min-height: 18px;
      margin: 0;
    }
  `,
  standalone: true,
  imports: [IonicModule, FormsModule, BottomSheetComponent],
})
export class WeighInSheetComponent extends LogSheet implements OnInit {
  private weighIns = inject(WeighInsService);

  /** The day to start with */
  date!: string;
  /** The weigh-in to change; its day stays */
  weighIn?: WeighIn;

  protected readonly today = localDay();
  protected readonly firstDate = FIRST_DATE;
  protected readonly fullDate = fullDate;

  protected readonly weight = signal('');
  protected readonly day = signal('');
  /** While the weight is being typed: 7 may become 73 */
  protected readonly typing = signal(false);

  private kg = computed(() => typedNumber(this.weight(), WEIGHT));
  protected readonly weightProblem = computed(() => {
    const kg = this.kg();
    return typeof kg === 'number' || (kg === 'below-min' && this.typing()) ? '' : REASONS[kg];
  });
  protected readonly dayProblem = computed(() => {
    // One from the list keeps its day, which after a flight west can be tomorrow
    if (this.weighIn) return '';
    if (!this.day() || this.day() > this.today) return 'Choose today or an earlier day.';
    return this.day() < FIRST_DATE ? 'Choose a day from 1900 on.' : '';
  });
  /** Until the weigh-ins are there, or can't be loaded, it can't be told what saving would replace */
  private waiting = computed(() => !this.weighIns.weighIns() && !this.weighIns.error());
  protected readonly ready = computed(
    () => typeof this.kg() === 'number' && !this.dayProblem() && !this.waiting() && !this.saving(),
  );

  /** What the day has; undefined when the weigh-ins are not loaded */
  private existing = computed(() => {
    const weighIns = this.weighIns.weighIns();
    return weighIns ? (weighIns.find(({ date }) => date === this.day()) ?? null) : undefined;
  });
  protected readonly replaces = computed(() => {
    if (this.waiting()) return 'Loading your weigh-ins…';
    const existing = this.existing();
    return existing ? `This day has ${weightText(existing.weightKg)} kg. Saving replaces it.` : '';
  });

  ngOnInit() {
    this.day.set(this.date);
    if (this.weighIn) this.weight.set(String(this.weighIn.weightKg));
    if (!this.weighIns.weighIns()) this.weighIns.refresh();
  }

  /** Ready to type in, once the sheet has slid up */
  ionViewDidEnter() {
    void this.host.nativeElement.querySelector<HTMLIonInputElement>('ion-input[name="weight"]')?.setFocus();
  }

  protected typeWeight(text: string) {
    this.typing.set(true);
    this.weight.set(text);
  }

  /** So that typing replaces the weight */
  protected async selectAll(event: Event) {
    (await (event.target as HTMLIonInputElement).getInputElement()).select();
  }

  protected submit() {
    const kg = this.kg();
    if (typeof kg !== 'number' || !this.ready()) return;
    const replaced = this.existing();
    this.save(this.weighIns.save({ date: this.day(), weightKg: kg }).pipe(map((saved) => ({ saved, replaced }))));
  }

  protected delete() {
    this.close('delete');
  }
}
